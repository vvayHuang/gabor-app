import { ref, computed } from 'vue'
import { localDateKey, diffDateKeys } from '~/utils/date'
import { readStoredUserId } from '~/utils/session'
import type { Database } from '~/types/database.types'
import { clampDifficultyLevel } from '~/composables/useGameState'

type GameStatsRow = Database['public']['Tables']['game_stats']['Row']

export interface GameSessionData {
    id?: string
    score: number
    accuracy: number
    correct_count: number
    incorrect_count: number
    avg_response_time: number
    total_time_ms: number
    created_at?: string
}

export interface GameStats {
    highScore: number
    // 注意：名稱容易誤會。這是「歷來最長連續天數」，不是目前連續天數（那是 currentStreak）。
    // 對應雲端 game_stats.consecutive_days，欄位改名要動資料庫，暫不處理。
    consecutiveDays: number
    totalTimeMinutes: number
    totalXP: number
    totalSessions: number
    lastPlayedDate: string
    currentStreak: number
    achievements: Record<string, string> // YYYY-MM-DD -> 'level-1' to 'level-5'
    recentSessions: GameSessionData[]
    // 能力難度（1–100）：上一局 staircase 結束時的難度，下一局從這裡開始。
    // 沒有值時以 XP 等級當起點。
    difficultyLevel?: number
    // 能力難度是什麼時候設定的（ISO 時間）。難度會升也會降，不能像 XP 那樣累加，
    // 多裝置之間以「最後設定的那一方」為準，本機與雲端都靠這個時間比較新舊。
    difficultyUpdatedAt?: string
}

const STORAGE_KEY = 'gabor_game_stats'
// 記錄本機這份統計屬於哪個帳號，切換帳號時才能判斷本地資料是否可沿用
const STORAGE_OWNER_KEY = 'gabor_game_stats_owner'
// 上傳失敗的場次佇列，等下次載入或下一局結算時重送
const PENDING_SESSIONS_KEY = 'gabor_pending_sessions'
const MAX_PENDING_SESSIONS = 50

// 尚未累加到雲端的增量（XP、訓練分鐘、場次）。雲端由 increment_stats RPC 做加法，
// 兩台裝置各自送出自己的增量，才不會像整列 upsert 那樣後存者蓋掉先存者。
const PENDING_DELTA_KEY = 'gabor_pending_stats_delta'

interface StatsDelta {
    xp: number
    minutes: number
    sessions: number
}

const createEmptyDelta = (): StatsDelta => ({ xp: 0, minutes: 0, sessions: 0 })

let pendingDelta: StatsDelta = createEmptyDelta()

const readPendingDelta = (): StatsDelta => {
    try {
        const parsed = JSON.parse(localStorage.getItem(PENDING_DELTA_KEY) || 'null')
        return {
            xp: Number(parsed?.xp) || 0,
            minutes: Number(parsed?.minutes) || 0,
            sessions: Number(parsed?.sessions) || 0
        }
    } catch (e) {
        console.error('Failed to parse pending stats delta:', e)
        return createEmptyDelta()
    }
}

// The batch of stats last sent to increment_stats, kept until the server's answer arrives. Without
// an answer the cloud may or may not have added it, so it is resent unchanged under the same
// p_sync_id, and the server ignores an id it has already applied. pendingDelta still includes it.
const UNCONFIRMED_SYNC_KEY = 'gabor_unconfirmed_stats_sync'

type StatsSync = Database['public']['Functions']['increment_stats']['Args'] & {
    p_sync_id: string
    p_xp: number
    p_minutes: number
    p_sessions: number
}

let unconfirmedSync: StatsSync | null = null

const readUnconfirmedSync = (): StatsSync | null => {
    try {
        return JSON.parse(localStorage.getItem(UNCONFIRMED_SYNC_KEY) || 'null')
    } catch (e) {
        console.error('Failed to parse unconfirmed stats sync:', e)
        return null
    }
}

// Set until this device has read the account's cloud stats once (new device, reinstalled app,
// switched account). Until then the local difficulty only starts from 1, so it must not replace
// the cloud's, however recent it is.
const CLOUD_UNREAD_KEY = 'gabor_cloud_stats_unread'

let cloudUnread = false
// The cloud difficulty arrived for the first time during a game that had started without it,
// so that game's result says nothing about the player's real level
let skipGameDifficulty = false

// How long a page may wait for the first cloud read before it goes on with the local data
const CLOUD_WAIT_MS = 3000
// A stalled request never fails by itself and would block every later sync
const REQUEST_TIMEOUT_MS = 10000

let cloudWaitUntil = 0

// AbortSignal.timeout() needs iOS 16; the app supports iOS 15
const requestTimeout = (): AbortSignal => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    return controller.signal
}

// PostgREST 找不到函式（migration 尚未套用）時的錯誤碼
const FUNCTION_NOT_FOUND = 'PGRST202'

// 佇列中的一筆場次：id 與 created_at 在結算當下就決定，重送時沿用，
// 這樣即使「雲端其實已寫入、只是回應沒收到」，重送也會撞主鍵而不會多一筆。
interface PendingSession {
    id: string
    user_id: string
    score: number
    accuracy: number
    correct_count: number
    incorrect_count: number
    avg_response_time: number
    total_time_ms: number
    created_at: string
}

// Postgres unique_violation：代表這筆 id 已經在雲端，視為上傳成功
const UNIQUE_VIOLATION = '23505'

const readPendingSessions = (): PendingSession[] => {
    try {
        const raw = localStorage.getItem(PENDING_SESSIONS_KEY)
        const parsed = raw ? JSON.parse(raw) : []
        return Array.isArray(parsed) ? parsed : []
    } catch (e) {
        console.error('Failed to parse pending sessions:', e)
        return []
    }
}

const writePendingSessions = (pending: PendingSession[]) => {
    if (pending.length === 0) {
        localStorage.removeItem(PENDING_SESSIONS_KEY)
    } else {
        localStorage.setItem(PENDING_SESSIONS_KEY, JSON.stringify(pending.slice(-MAX_PENDING_SESSIONS)))
    }
}

// crypto.randomUUID 只在安全來源（https / localhost）可用，其他情況退回用 getRandomValues 組 v4 UUID
const newUuid = (): string => {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6]! & 0x0f) | 0x40
    bytes[8] = (bytes[8]! & 0x3f) | 0x80
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0'))
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`
}

// 同一時間只跑一輪重送，避免 loadStats 與結算同時觸發而重複上傳
let flushInFlight: Promise<void> | null = null

// Reading the cloud and saving to it both run in the background, one at a time.
// Overlapping saves would send the same pendingDelta twice.
let cloudSync: { userId: string, promise: Promise<void> } | null = null
let saveInFlight: Promise<void> | null = null
let saveAgain = false
// Bumped by resetStats() (sign-out), so a response that arrives afterwards is dropped
let statsGeneration = 0

const createEmptyStats = (): GameStats => ({
    highScore: 0,
    consecutiveDays: 0,
    totalTimeMinutes: 0,
    totalXP: 0,
    totalSessions: 0,
    lastPlayedDate: '',
    currentStreak: 0,
    achievements: {},
    recentSessions: []
})

// Singleton State
const stats = ref<GameStats>(createEmptyStats())

const isLoaded = ref(false)
// 已載入資料所屬的使用者 id（未登入為 null），用來偵測帳號切換
const loadedUserId = ref<string | null>(null)
// 雲端統計是否已成功讀回（含「雲端還沒有資料」的新帳號情境）。
// 沒讀回來就不准 upsert，否則會用空白統計整列覆蓋掉雲端既有紀錄。
const cloudLoaded = ref(false)

export function useGamePersistence() {
    const supabase = useSupabaseClient()
    // 注意：@nuxtjs/supabase v2 的 useSupabaseUser() 回傳的是 JWT claims（JwtPayload），
    // 不是 User 物件，使用者 id 的欄位名稱是 `sub` 而非 `id`。
    const claims = useSupabaseUser()
    // Verified over the network. Only this one allows reading or writing the cloud: without a valid
    // session Supabase answers as an anonymous user, which looks like "this account has no data yet".
    const verifiedUserId = computed(() => claims.value?.sub ?? null)
    // Whose data is on this device. Falls back to the stored session when offline; otherwise a
    // signed-in user's game is saved as a guest's and removed on the next online launch.
    // Not a computed: cookies are not reactive, so a cached value could outlive a sign-out.
    const cookiePrefix = useRuntimeConfig().public.supabase.cookiePrefix
    const localUserId = () => verifiedUserId.value ?? readStoredUserId(cookiePrefix)

    // Returns a check for use after an await: is this still the same signed-in account?
    const trackAccount = (userId: string) => {
        const generation = statsGeneration
        return () => generation === statsGeneration && localUserId() === userId
    }

    // 本機寫入一律連同「擁有者」一起記錄，避免帳號切換後誤用他人資料
    const persistLocal = () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stats.value))
        localStorage.setItem(PENDING_DELTA_KEY, JSON.stringify(pendingDelta))
        if (unconfirmedSync) {
            localStorage.setItem(UNCONFIRMED_SYNC_KEY, JSON.stringify(unconfirmedSync))
        } else {
            localStorage.removeItem(UNCONFIRMED_SYNC_KEY)
        }
        if (cloudUnread) {
            localStorage.setItem(CLOUD_UNREAD_KEY, '1')
        } else {
            localStorage.removeItem(CLOUD_UNREAD_KEY)
        }
        const owner = localUserId()
        if (owner) {
            localStorage.setItem(STORAGE_OWNER_KEY, owner)
        } else {
            localStorage.removeItem(STORAGE_OWNER_KEY)
        }
    }

    const loadStats = async () => {
        if (typeof window === 'undefined') return

        const userId = localUserId()
        // 只有「同一個帳號且已載入過」才可略過；帳號切換時必須重新載入，
        // 否則新帳號會沿用前一位使用者的統計，並在結算時 upsert 覆蓋雲端資料。
        if (isLoaded.value && loadedUserId.value === userId) {
            await waitForCloud(userId)
            return
        }

        cloudLoaded.value = false

        const storedOwner = localStorage.getItem(STORAGE_OWNER_KEY)
        const localBelongsToOther = !!userId && !!storedOwner && storedOwner !== userId
        // 本機資料沒有擁有者＝未登入時（訪客）玩的。登入後一律只用帳號的紀錄，
        // 訪客紀錄不帶進帳號（2026-10-15，Way 決定；登入頁會先提示）
        const localIsGuest = !!userId && !storedOwner

        if (localBelongsToOther || localIsGuest) {
            // 本機是別的帳號或訪客的資料：先清空，等雲端資料回來再填
            stats.value = createEmptyStats()
            pendingDelta = createEmptyDelta()
            unconfirmedSync = null
            cloudUnread = true
            localStorage.removeItem(STORAGE_KEY)
            localStorage.removeItem(STORAGE_OWNER_KEY)
            localStorage.removeItem(PENDING_DELTA_KEY)
            localStorage.removeItem(UNCONFIRMED_SYNC_KEY)
        } else {
            pendingDelta = readPendingDelta()
            unconfirmedSync = readUnconfirmedSync()
            cloudUnread = localStorage.getItem(CLOUD_UNREAD_KEY) === '1'
            const stored = localStorage.getItem(STORAGE_KEY)
            if (stored) {
                try {
                    const parsed = JSON.parse(stored)
                    stats.value = {
                        ...stats.value,
                        ...parsed,
                        totalXP: parsed.totalXP || 0,
                        achievements: parsed.achievements || {},
                        recentSessions: parsed.recentSessions || []
                    }
                } catch (e) {
                    console.error('Failed to parse game stats:', e)
                }
            }
        }

        loadedUserId.value = userId
        isLoaded.value = true
        cloudWaitUntil = Date.now() + CLOUD_WAIT_MS
        await waitForCloud(userId)
    }

    // Reads the cloud if that has not worked yet (e.g. launched offline). Only the first few seconds
    // after loading hold up the page; later attempts run in the background.
    const waitForCloud = async (userId: string | null) => {
        if (userId && !cloudLoaded.value) {
            const sync = syncFromCloud(userId)
            const waitMs = cloudWaitUntil - Date.now()
            if (waitMs > 0) await Promise.race([sync, new Promise(resolve => setTimeout(resolve, waitMs))])
        }
        // A game calls loadStats() before it takes its starting difficulty
        skipGameDifficulty = false
    }

    // True when no XP, minutes or sessions are waiting to be added to the cloud totals
    const isSynced = () => !pendingDelta.xp && !pendingDelta.minutes && !pendingDelta.sessions

    const syncFromCloud = (userId: string): Promise<void> => {
        if (verifiedUserId.value !== userId) return Promise.resolve()
        if (cloudSync?.userId === userId) return cloudSync.promise

        const promise = (async () => {
            // 先補傳上次失敗的場次，接著抓回來的歷史紀錄才會包含它們
            await flushPendingSessions(userId)
            // A batch without an answer may already be in the cloud totals. Settle it before reading
            // them, or it shows up twice; if that fails, keep the local numbers and try again later.
            const isSettled = await sendUnconfirmedSync(userId)
            await Promise.all([
                isSettled && fetchFromCloud(userId),
                fetchSessionHistory(userId)
            ])
            // A game played after launching offline has not been sent yet: the cloud row was not
            // loaded then. Send it now instead of after the next game, without holding up the page.
            if (cloudLoaded.value && !isSynced()) void saveStats()
        })().finally(() => {
            if (cloudSync?.promise === promise) cloudSync = null
        })
        cloudSync = { userId, promise }
        return promise
    }

    // The local streak only counts the days this device knows about. If the cloud's streak reaches the
    // day before it (or overlaps it), they are one streak.
    const joinStreaks = (local: GameStats, cloudStreak: number, cloudDate: string): number => {
        if (!cloudDate) return local.currentStreak
        const daysSinceCloud = diffDateKeys(cloudDate, local.lastPlayedDate)
        if (daysSinceCloud > local.currentStreak) return local.currentStreak
        return Math.max(local.currentStreak, cloudStreak + daysSinceCloud)
    }

    // 以雲端資料列為準更新本機；累計值要再加上還沒送出的增量，
    // 否則離線時玩的進度會在下次載入時被雲端的舊數字蓋掉。
    // keepLocalBest：本機資料屬於同一個帳號時，最高分、最長連續、徽章、目前連續
    // 改用與 increment_stats 相同的規則合併，離線拿到、還沒同步的紀錄才不會被雲端舊值蓋掉；
    // 下一次 saveStats() 會把它們送上去。
    const applyCloudRow = (data: GameStatsRow, keepLocalBest = false) => {
        const local = stats.value
        const cloudAchievements = data.achievements || {}
        const cloudDate = (data.last_played_date || '').slice(0, 10)
        const localIsNewer = keepLocalBest && local.lastPlayedDate > cloudDate

        let achievements = cloudAchievements
        if (keepLocalBest) {
            // 徽章值是 'level-1'..'level-5'，字串比較就能取較高的一級（與伺服器的 max() 相同）
            achievements = { ...cloudAchievements }
            for (const [day, badge] of Object.entries(local.achievements || {})) {
                const cloudBadge = achievements[day]
                if (!cloudBadge || badge > cloudBadge) achievements[day] = badge
            }
        }

        stats.value = {
            ...local,
            highScore: Math.max(data.high_score || 0, keepLocalBest ? local.highScore : 0),
            consecutiveDays: Math.max(data.consecutive_days || 0, keepLocalBest ? local.consecutiveDays : 0),
            totalTimeMinutes: (data.total_time_minutes || 0) + pendingDelta.minutes,
            totalXP: (data.total_xp || 0) + pendingDelta.xp,
            totalSessions: (data.total_sessions || 0) + pendingDelta.sessions,
            lastPlayedDate: localIsNewer ? local.lastPlayedDate : data.last_played_date || '',
            currentStreak: localIsNewer ? joinStreaks(local, data.current_streak || 0, cloudDate) : data.current_streak || 0,
            achievements
        }

        // 能力難度：雲端的值比本機新才採用，否則保留本機（例如離線玩完、還沒送上去的那一局）。
        // 這台裝置還沒讀過雲端時一律採用雲端的值，本機的只是從 1 開始的暫時值。
        if (data.difficulty_level != null) {
            const cloudTime = Date.parse(data.difficulty_updated_at ?? '') || 0
            const localTime = Date.parse(stats.value.difficultyUpdatedAt ?? '') || 0
            if (cloudUnread || stats.value.difficultyLevel == null || cloudTime > localTime) {
                stats.value.difficultyLevel = clampDifficultyLevel(data.difficulty_level)
                stats.value.difficultyUpdatedAt = data.difficulty_updated_at ?? undefined
                skipGameDifficulty = cloudUnread
            }
        }
    }

    // 回傳 true 代表雲端還沒有這個帳號的資料列（新帳號）
    const fetchFromCloud = async (userId: string): Promise<boolean> => {
        const isSameAccount = trackAccount(userId)
        try {
            const { data, error } = await supabase
                .from('game_stats')
                .select(`*`)
                .eq('user_id', userId)
                .abortSignal(requestTimeout())
                .single()

            if (!isSameAccount()) return false
            if (error && error.code !== 'PGRST116') throw error

            // PGRST116 = 雲端還沒有這個帳號的資料列，屬於正常的新帳號情境，
            // 一樣視為「已同步」，第一次結算才寫得進去。
            cloudLoaded.value = true

            if (data) {
                // 只有本機資料確定屬於這個帳號，才把本機的最高分／徽章等跟雲端合併。
                // Checked now, not before the request: a game may have been saved in the meantime.
                applyCloudRow(data, localStorage.getItem(STORAGE_OWNER_KEY) === userId)
            } else {
                // 雲端還沒有資料列：本機現有的累計（這個帳號還沒同步上去的）
                // 全部算作待上傳的增量，第一次存檔時一次加上去。
                pendingDelta = {
                    xp: stats.value.totalXP,
                    minutes: stats.value.totalTimeMinutes,
                    sessions: stats.value.totalSessions
                }
            }
            cloudUnread = false
            persistLocal()
            return !data
        } catch (e) {
            if (isSameAccount()) cloudLoaded.value = false
            console.error('Error fetching stats from cloud:', e)
            return false
        }
    }

    const fetchSessionHistory = async (userId: string) => {
        const isSameAccount = trackAccount(userId)
        try {
            const { data, error } = await supabase
                .from('game_sessions')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
                .limit(50) // 增加抓取量以利趨勢計算
                .abortSignal(requestTimeout())

            if (!isSameAccount()) return
            if (error) throw error

            if (data) {
                stats.value.recentSessions = data.map(s => ({
                    id: s.id,
                    score: s.score,
                    accuracy: s.accuracy,
                    correct_count: s.correct_count,
                    incorrect_count: s.incorrect_count,
                    avg_response_time: s.avg_response_time,
                    total_time_ms: s.total_time_ms,
                    created_at: s.created_at
                }))
                persistLocal()
            }
        } catch (e) {
            console.error('Error fetching session history:', e)
        }
    }

    // 寫入一筆場次；id 已存在（重送撞主鍵）也算成功
    const uploadSession = async (row: PendingSession): Promise<boolean> => {
        try {
            const { error } = await supabase.from('game_sessions').insert(row).abortSignal(requestTimeout())
            if (error && error.code !== UNIQUE_VIOLATION) throw error
            return true
        } catch (e) {
            console.error('Error recording session to cloud:', e)
            return false
        }
    }

    // 重送目前帳號的待上傳場次。其他帳號的留在佇列裡，等該帳號下次登入再送。
    const flushPendingSessions = (userId: string): Promise<void> => {
        if (typeof window === 'undefined' || verifiedUserId.value !== userId) return Promise.resolve()
        if (flushInFlight) return flushInFlight

        flushInFlight = (async () => {
            // 每一輪都重讀佇列，期間新加入的場次才會一起送出。
            // Newest first, so an old row the server keeps rejecting cannot block later games.
            for (;;) {
                const row = readPendingSessions().filter(item => item.user_id === userId).at(-1)
                // 一筆失敗就停：多半是還沒連上網，後面的也不會成功
                if (!row || !(await uploadSession(row))) break
                writePendingSessions(readPendingSessions().filter(item => item.id !== row.id))
            }
        })().finally(() => {
            flushInFlight = null
        })

        return flushInFlight
    }

    // 注意：不在此處呼叫 saveStats()，避免與其他結算函式（updateHighScore 等）
    // 各自觸發重複的 upsert。呼叫端應在所有結算函式跑完後，
    // 自行呼叫一次 saveStats() 統一持久化。
    // The session is queued on the device before it is uploaded, and the upload is not awaited:
    // a stalled connection must not hold up the results page or lose the game.
    const recordSession = (sessionData: GameSessionData) => {
        // 先更新本地狀態（樂觀更新）
        const createdAt = new Date().toISOString()
        const tempSession = { ...sessionData, created_at: createdAt }
        stats.value.recentSessions = [tempSession, ...stats.value.recentSessions].slice(0, 50)
        stats.value.totalSessions++

        const userId = localUserId()
        if (userId) {
            pendingDelta.sessions++

            const row: PendingSession = {
                id: newUuid(),
                user_id: userId,
                score: sessionData.score,
                accuracy: sessionData.accuracy,
                correct_count: sessionData.correct_count,
                incorrect_count: sessionData.incorrect_count,
                avg_response_time: sessionData.avg_response_time,
                total_time_ms: sessionData.total_time_ms,
                created_at: createdAt
            }

            writePendingSessions([...readPendingSessions(), row])
            void flushPendingSessions(userId)
        }
    }

    // Writes to the device right away; the returned promise is the cloud sync, which callers
    // do not need to wait for.
    const saveStats = (): Promise<void> => {
        if (typeof window === 'undefined') return Promise.resolve()

        persistLocal()

        if (saveInFlight) {
            saveAgain = true
            return saveInFlight
        }
        saveInFlight = (async () => {
            do {
                saveAgain = false
                await pushStatsToCloud()
            } while (saveAgain)
        })().finally(() => {
            saveInFlight = null
        })
        return saveInFlight
    }

    const pushStatsToCloud = async () => {
        const userId = verifiedUserId.value
        if (!userId) return

        // 雲端資料還沒成功讀回來就不要寫：這時本機的徽章／連續天數可能是空白的，
        // 而且還不知道雲端有沒有資料列，無法判斷本機累計是否該整筆算作增量。
        if (!cloudLoaded.value) {
            console.warn('Skip cloud sync: cloud stats not loaded yet')
            return
        }

        // An earlier batch still without an answer goes first, on its own
        if (!(await sendUnconfirmedSync(userId))) return

        // 送出當下的增量快照；等待回應期間若又有新增量，回來後只扣掉已送出的部分
        unconfirmedSync = {
            p_sync_id: newUuid(),
            p_xp: pendingDelta.xp,
            p_minutes: pendingDelta.minutes,
            p_sessions: pendingDelta.sessions,
            p_high_score: stats.value.highScore,
            p_longest_streak: longestStreak.value,
            p_current_streak: stats.value.currentStreak,
            p_last_played_date: stats.value.lastPlayedDate,
            p_achievements: { ...stats.value.achievements },
            p_difficulty_level: stats.value.difficultyLevel ?? null,
            p_difficulty_updated_at: stats.value.difficultyUpdatedAt ?? null
        }
        persistLocal()
        await sendUnconfirmedSync(userId)
    }

    // Returns true when no batch is left without an answer
    const sendUnconfirmedSync = async (userId: string): Promise<boolean> => {
        const sync = unconfirmedSync
        if (!sync) return true

        const isSameAccount = trackAccount(userId)
        try {
            const { data, error } = await callIncrementStats(sync)

            // Signed out, or already settled by another call, while waiting
            if (!isSameAccount() || unconfirmedSync !== sync) return false

            if (error?.code === FUNCTION_NOT_FOUND) {
                // Nothing was added, so there is no answer to wait for
                unconfirmedSync = null
                // 整列 upsert 會蓋掉雲端，還沒讀回雲端資料前不能用
                if (!cloudLoaded.value) return true
                // migration 尚未套用：退回舊的整列 upsert，功能照常但仍有多裝置覆蓋問題
                console.warn('increment_stats RPC not found, falling back to full-row upsert')
                await upsertFullRow(userId)
                return true
            }
            if (error) throw error

            confirmSent({ xp: sync.p_xp, minutes: sync.p_minutes, sessions: sync.p_sessions })
            // Keep the local best: another game may have ended while this request was running
            if (data) applyCloudRow(data, true)
            persistLocal()
            return true
        } catch (e) {
            console.error('Error saving stats to cloud:', e)
            return false
        }
    }

    // Migrations are applied by hand, so the deployed function may not know the newer parameters
    // yet. Then call it without them: adding still works, but a repeated batch is counted twice
    // (no p_sync_id) or the difficulty stays on this device (no p_difficulty_*).
    const callIncrementStats = async (sync: StatsSync) => {
        const { p_sync_id, ...withoutSyncId } = sync
        const { p_difficulty_level, p_difficulty_updated_at, ...withoutDifficulty } = withoutSyncId

        let result = await supabase.rpc('increment_stats', sync).abortSignal(requestTimeout())
        if (result.error?.code === FUNCTION_NOT_FOUND) result = await supabase.rpc('increment_stats', withoutSyncId).abortSignal(requestTimeout())
        if (result.error?.code === FUNCTION_NOT_FOUND) result = await supabase.rpc('increment_stats', withoutDifficulty).abortSignal(requestTimeout())
        return result
    }

    const confirmSent = (sent: StatsDelta) => {
        unconfirmedSync = null
        pendingDelta = {
            xp: pendingDelta.xp - sent.xp,
            minutes: pendingDelta.minutes - sent.minutes,
            sessions: pendingDelta.sessions - sent.sessions
        }
    }

    // Before signing out, which clears this device: send what is still only stored here.
    // Returns false if some progress could not be synced and would be lost.
    const syncPendingStats = async (): Promise<boolean> => {
        await loadStats()
        if (isSynced()) return true

        const userId = verifiedUserId.value
        if (!userId) return false
        if (!cloudLoaded.value) await syncFromCloud(userId)
        await saveStats()
        return isSynced()
    }

    // increment_stats 不存在時的後備路徑（S01 之前的行為）
    const upsertFullRow = async (userId: string) => {
        const sent = { ...pendingDelta }
        const isSameAccount = trackAccount(userId)
        const payload = {
            user_id: userId,
            high_score: stats.value.highScore,
            consecutive_days: longestStreak.value,
            total_time_minutes: stats.value.totalTimeMinutes,
            total_xp: stats.value.totalXP,
            total_sessions: stats.value.totalSessions,
            current_level: currentLevel.value,
            current_streak: stats.value.currentStreak,
            achievements: stats.value.achievements,
            last_played_date: stats.value.lastPlayedDate,
            updated_at: new Date().toISOString()
        }

        const { error } = await supabase
            .from('game_stats')
            .upsert(payload, { onConflict: 'user_id' })

        if (error) throw error
        if (!isSameAccount()) return

        // 整列已寫上去，送出當下的增量都已包含在內
        confirmSent(sent)
        persistLocal()
    }

    const currentLevel = computed(() => Math.floor(Math.sqrt(stats.value.totalXP / 100)) + 1)

    // 訓練實際使用的起始難度，與 XP 等級（進度／稱號）分開
    const difficultyLevel = computed(() => clampDifficultyLevel(stats.value.difficultyLevel ?? currentLevel.value))

    const levelProgress = computed(() => {
        const lvl = currentLevel.value
        const xpForCurrent = Math.pow(lvl - 1, 2) * 100
        const xpForNext = Math.pow(lvl, 2) * 100
        const range = xpForNext - xpForCurrent
        const progress = stats.value.totalXP - xpForCurrent
        return Math.min(100, Math.max(0, (progress / range) * 100))
    })

    const longestStreak = computed(() => {
        const achievementDates = Object.keys(stats.value.achievements || {}).sort()
        if (achievementDates.length === 0) return stats.value.consecutiveDays

        let longest = 1
        let current = 1

        for (let i = 1; i < achievementDates.length; i++) {
            const previousDate = new Date(`${achievementDates[i - 1]}T00:00:00`)
            const currentDate = new Date(`${achievementDates[i]}T00:00:00`)
            const diffDays = Math.round((currentDate.getTime() - previousDate.getTime()) / (1000 * 60 * 60 * 24))

            if (diffDays === 1) {
                current++
                longest = Math.max(longest, current)
            } else if (diffDays > 1) {
                current = 1
            }
        }

        return longest
    })

    const rankName = computed(() => {
        const lvl = currentLevel.value
        if (lvl >= 60) return '視覺大師'
        if (lvl >= 30) return '鷹之眼'
        if (lvl >= 10) return '探險家'
        return '觀察者'
    })

    // 純本地狀態異動，不觸發網路請求；由呼叫端統一呼叫 saveStats() 持久化
    const addXP = (amount: number) => {
        const xp = Math.round(amount)
        stats.value.totalXP += xp
        if (localUserId()) pendingDelta.xp += xp
    }

    const recordAchievement = (level: number) => {
        const today = localDateKey()
        // 徽章與 XP 都用鉗制後的等級，避免高分場次拿到超出徽章上限的 XP
        const cappedLevel = Math.min(5, Math.max(1, level))
        const levelKey = `level-${cappedLevel}`

        const existingLevel = stats.value.achievements[today]
        if (existingLevel) {
            const existingNum = parseInt(existingLevel.split('-')[1])
            if (cappedLevel > existingNum) {
                stats.value.achievements[today] = levelKey
            }
        } else {
            stats.value.achievements[today] = levelKey
        }

        // 降低成就 XP：每個級別 10 XP
        addXP(cappedLevel * 10)
    }

    const updateHighScore = (score: number) => {
        if (score > stats.value.highScore) {
            stats.value.highScore = score
        }
        // 大幅降低分數轉換 XP：從 0.5 降至 0.05
        // 例如 2000 分只給 100 XP，比較合理
        addXP(score * 0.05)
    }

    const updateConsecutiveDays = () => {
        const today = localDateKey()
        const lastPlayed = stats.value.lastPlayedDate

        if (!lastPlayed) {
            stats.value.currentStreak = 1
            stats.value.consecutiveDays = Math.max(stats.value.consecutiveDays, stats.value.currentStreak)
            addXP(50)
        } else {
            const diffDays = diffDateKeys(lastPlayed, today)

            if (diffDays === 0) return

            if (diffDays === 1) {
                stats.value.currentStreak++
                stats.value.consecutiveDays = Math.max(stats.value.consecutiveDays, stats.value.currentStreak)
                addXP(30)
            } else {
                stats.value.currentStreak = 1
                stats.value.consecutiveDays = Math.max(stats.value.consecutiveDays, stats.value.currentStreak)
            }
        }

        stats.value.lastPlayedDate = today
    }

    // 純本地狀態異動；由呼叫端統一呼叫 saveStats() 持久化
    const setDifficultyLevel = (level: number) => {
        if (skipGameDifficulty) return
        stats.value.difficultyLevel = clampDifficultyLevel(level)
        stats.value.difficultyUpdatedAt = new Date().toISOString()
    }

    const addTrainingTime = (milliseconds: number) => {
        const minutes = Math.max(1, Math.floor(milliseconds / 60000))
        stats.value.totalTimeMinutes += minutes
        if (localUserId()) pendingDelta.minutes += minutes
        addXP(minutes * 10)
    }

    // 刪除帳號後丟掉該帳號還沒補傳的場次（帳號已不存在，永遠送不上去）
    const clearPendingSessions = (userId: string) => {
        if (typeof window === 'undefined') return
        writePendingSessions(readPendingSessions().filter(row => row.user_id !== userId))
    }

    // 本機有訪客（未登入時）玩過的紀錄：登入前要提示這些紀錄不會保留
    const hasGuestRecords = () => {
        if (typeof window === 'undefined') return false
        if (localStorage.getItem(STORAGE_OWNER_KEY)) return false
        try {
            const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
            return (stored.totalSessions || 0) > 0
        } catch {
            return false
        }
    }

    const resetStats = async () => {
        statsGeneration++
        stats.value = createEmptyStats()
        pendingDelta = createEmptyDelta()
        unconfirmedSync = null
        cloudUnread = false
        // 只清本機。雲端改成累加後，這裡不需要也不應該再寫雲端。
        if (typeof window !== 'undefined') persistLocal()
        // 清掉載入旗標，下一位登入的使用者才會真的重新向雲端拉資料
        isLoaded.value = false
        loadedUserId.value = null
        cloudLoaded.value = false
        if (typeof window !== 'undefined') {
            localStorage.removeItem(STORAGE_OWNER_KEY)
        }
    }

    return {
        stats,
        currentLevel,
        difficultyLevel,
        levelProgress,
        longestStreak,
        rankName,
        loadStats,
        saveStats,
        syncPendingStats,
        recordSession,
        recordAchievement,
        updateHighScore,
        updateConsecutiveDays,
        addTrainingTime,
        setDifficultyLevel,
        clearPendingSessions,
        hasGuestRecords,
        resetStats
    }
}
