# 產品需求文件 (PRD)：Gabor Patch

> 版本：v2.0（2026-10-07）
> 狀態：MVP 已完成，進入「修正與優化」階段
> 進度（2026-10-14）：P0（B01–B08）、清理（C01–C11）、同步（S01–S03）、遊戲設計（D01–D03）已完成並 commit；iOS 實機已可啟動與登入（B06–B08），隔天仍保持登入已確認。依實機試玩調整了對比、粗細擾動與角度差（D04，`a458399`、`742b417`）。D04 三項調整皆已由 Way 實機確認（訓練難度 34 時角度差合適）；B05、C02、D02 的實機觀感與 B04 的 3x 清晰度也已確認。S01 多裝置累加與 D01 難度雲端同步已用 iPhone＋網頁登入同一帳號實測通過，S02 斷網補傳也已於 iPhone 實測通過。剩餘為 B04／B05 的 6×8 實機確認與 D01 正確率觀察，下一步見第 8 節第 7 點。
> 進度（2026-10-16）：R07 完成並 push：App 改名「小波」（Wavelet）、Bundle ID `online.vvayhuang.wavelet`、新的 App 圖示（含深色與著色）、App 內 Logo、側邊欄圖示與 favicon 換成新圖像；支援頁已重新部署。待實機確認深色／著色圖示與英文名稱。
> 進度（2026-10-19）：R04 需付費的 Apple Developer 帳號，Way 決定暫緩；R06 聯絡信箱尚未決定。先做不需付費的上架準備（R08 的 App 端與 App Store Connect 資料）：App 隱私清單、出口加密聲明、上架文字草稿與 6.9 吋截圖，見第 7.5 節 R08。
> 本文件同時是 Claude Code 的執行清單：第 7 節的每一項都有 ID、範圍、驗收標準，可以逐項交辦。

---

## 1. 產品概述

- **產品名稱**：Gabor Patch（repo：gabor-app）
- **一句話**：每天幾分鐘，在一格一格的 Gabor 斑塊裡找出「角度不一樣的那一個」，用遊戲化的方式訓練視覺對方向與對比的敏感度。
- **平台**：Web（Nuxt 4）＋ iOS（Capacitor 封裝）
- **後端**：Supabase（Google 登入、雲端存檔），LocalStorage 作為離線備援

## 2. 目標使用者

| 族群 | 需求 | 對產品的意義 |
| --- | --- | --- |
| 想養成每日小練習的人 | 短、簡單、有成就感 | Streak、徽章、每日目標要清楚 |
| 對視覺訓練有興趣的人 | 覺得「有科學根據」 | 刺激要精確（清晰、校準、難度合理） |
| 重視體驗的 App 使用者 | 流暢、好看 | 60 FPS、動效一致、深色模式 |

## 3. 產品目標與成功指標

1. **每日回訪**：使用者願意連續多天練習 → 觀察 Streak 分布、7 日留存。
2. **難度剛好**：每局正確率大致落在 70–85%（太簡單會無聊，太難會放棄）。
3. **刺激可信**：在不同裝置上，斑塊清晰、尺寸與頻率一致。
4. **資料不遺失**：換裝置、斷網、切換帳號都不會讓 XP / 紀錄消失或被覆蓋。

## 4. 使用者流程（現況）

```
index（啟動動畫）→ login（Google 登入）→ tutorial（首次教學）
→ prepare（準備）→ task/game-grid（訓練）→ daily-goal（本局結果）
→ streak（連續天數）→ completion
常駐導覽：prepare / records / profile / tutorial / settings（桌機）
```

## 5. 核心機制規格（As-built，作為改動前的基準）

### 5.1 一局的結構
- 一局 = 2 個階段 × 每階段 5 題。
- 每題：網格中只有 1 個目標斑塊與其他斑塊角度不同，每題只能作答一次；答錯記為錯誤，標示正確的格子後換下一題（D02）。
- 兩個階段連續使用同一條 staircase；第 2 階段不再額外加難度（原為「目前等級 + 5」，已於 D01 後續移除）。

### 5.2 難度引擎（`app/composables/useGameState.ts`）
- 下列公式的 `level` 是「能力難度」（1–100），不是 XP 等級（D01）。能力難度由局內 staircase 調整並跨局保留，XP 等級只用於進度與稱號。
- `contrast = max(0.25, 0.97^(level-1))`（D04 放慢，原為 `max(0.03, 0.94^(level-1))`）
- `angleOffset = max(2, 30 × 0.97^(level-1))`（度；D04 放慢，原為 `0.95`）
- `cyclesPerMm = 0.38 + level × 0.005`
- 網格：3×4 → 4×5（Lv8）→ 5×6（Lv20）→ 6×8（Lv45）
- 每格另有隨機擾動：頻率 ×0.25–0.75、sigma、相位、對比 ×1.0–1.10（原為頻率 ×0.28–0.66、對比 ×1.0–1.22；D03 縮為頻率 ×0.40–0.55，D04 放寬為 ×0.25–0.75）

### 5.3 分數與等級
- 答對：`100 + max(0, 400 − 反應時間ms/10)`
- XP 來源：分數×0.05、訓練分鐘×10、當日徽章（1–5 級）×10、連續天數 +30（首次 +50）
- `level = floor(sqrt(totalXP/100)) + 1`
- 稱號：觀察者 / 探險家（Lv10）/ 鷹之眼（Lv30）/ 視覺大師（Lv60）

### 5.4 存檔（`app/composables/useGamePersistence.ts`）
- LocalStorage 一律先寫（樂觀更新）；登入時同步 Supabase：
  - `game_stats`：彙總數據（整列 upsert）
  - `game_sessions`：每局紀錄
- 雲端尚未讀回前禁止 upsert（避免空白資料覆蓋雲端）。

### 5.5 不可破壞的技術限制
- `GaborCanvas.vue` 必須用原生 Canvas `ImageData` / `putImageData`，不可改成 p5.js，維持 60 FPS。
- p5.js 只用於裝飾背景（AuthFlowField / TidalWaves）。
- iOS OAuth：implicit flow、`gaborapp://login-callback`，回呼後 `setSession` 再以 `router.push` 換頁 —— 不要動。不要改回硬跳轉、不要手寫 auth cookie；`capacitor.config.json` 的 `CapacitorCookies` 與原生專案的 `SceneDelegate` 都不能拿掉（B06–B08）。
- 設計系統：只用 `main.css` 既有 MD3 token，不新增顏色；按鈕 `rounded-full`、卡片 `rounded-2xl`。

## 6. 功能需求總表

| ID | 功能 | 狀態 |
| --- | --- | --- |
| F01 | Gabor 斑塊渲染（原生 Canvas） | ✅ 完成（B04 已依 devicePixelRatio 繪製，iPhone 實機 5×6 清晰；6×8 未實機確認） |
| F02 | 訓練流程（2 階段 × 5 題 → 結果頁） | ✅ 完成 |
| F03 | 等級 / XP / 稱號 | ✅ 完成（D01：難度改由能力難度決定，與 XP 等級分開） |
| F04 | 每日徽章、Streak、行事曆 | ✅ 完成（時區 bug 已於 B01 修正） |
| F05 | Google 登入（Web + iOS deep link） | ✅ 完成（iOS 實機登入於 2026-10-13 修正並由 Way 實測通過，見 B06–B08；隔天是否仍保持登入待確認） |
| F06 | LocalStorage + Supabase 同步 | ✅ 完成（S01 改為雲端累加，已以兩台裝置實測；S02 失敗重送，已斷網實測） |
| F07 | 深色模式、音效開關 | ✅ 完成 |
| F08 | 紀錄頁（行事曆、統計、準確度趨勢） | 🔶 趨勢圖已接上紀錄頁（2026-12-17，過去 7 天每日平均準確度，沒訓練的日子不畫點）；未在瀏覽器或實機確認 |
| F09 | 響應式（手機 / 桌機） | ✅ 完成（B03 已修正手機大網格溢出） |
| F10 | 螢幕校準（px/mm） | ❌ 未實作（D03） |
| F11 | 鍵盤 / 無障礙操作 | 🔶 網格可用鍵盤操作並有標籤（C07）；未以螢幕報讀器實測，任務本身仍需視覺辨識 |
| F12 | E2E 測試 | 🔶 已建立主流程測試（`e2e/training-flow.spec.ts`）：未登入完成一局 → 結算頁 → LocalStorage 存檔 → 重新載入後個人頁仍有進度，桌機 1280×800 與手機 375×667 各跑一次（2026-10-12 兩次執行皆通過）。未涵蓋登入、Supabase 同步、答對時的計分與 staircase 數值 |

---

## 7. 改進清單（Claude Code 執行用）

**優先級**：P0 = 會出錯，先修；P1 = 影響體驗；P2 = 清理。
**「需決策」** 的項目會改動既有遊戲設計，**Way 確認方案前不要實作**。
**狀態標記**：✅ 已完成並 commit；🔶 已完成，但仍有驗收項目待實機或登入後確認；⏸ 待決策或待手動處理。

### 7.1 🔴 P0：Bug 修正

#### B01｜每日紀錄的日期用了 UTC，不是本地時間 ✅（`ce0fde7`）
- **問題**：`recordAchievement`、`updateConsecutiveDays` 用 `new Date().toISOString().split('T')[0]` 當「今天」，這是 UTC 日期。台灣早上 8 點前玩會記到前一天；`Calendar.vue` 又用本地日期讀，打卡點錯位、Streak 可能斷掉。`streak.vue` 的 rolling window 也用 `toISOString()`。
- **範圍**：`useGamePersistence.ts`、`pages/streak.vue`（可新增 `app/utils/date.ts`）
- **做法**：新增 `localDateKey(date = new Date())` 回傳本地 `YYYY-MM-DD`；所有「日期 key」改用它。連續天數的天數差用本地日期計算（不要用 `new Date('YYYY-MM-DD')`，它會被解析成 UTC）。
- **驗收**：
  - [x] 在 UTC+8 早上 7 點完成一局，行事曆與 streak 頁都標在「今天」
  - [x] 連續兩天（本地日期）各玩一局，`currentStreak` = 2
  - [x] 既有資料不需遷移（舊 key 照常顯示）— key 格式未變，未用真實舊資料實測

#### B02｜反應時間把進場動畫也算進去 ✅（`56b80b2`）
- **問題**：`generateLevel()` 在進場動畫開始前就設定 `clickStartTime`。進場動畫 = 0.5s + 0.04s ×（格數−1），12 格約 0.9 秒、48 格約 2.4 秒，格子越多速度加分被扣越多。
- **範圍**：`pages/task/game-grid.vue`
- **做法**：在 `playGridEntrance()` 的 tween `onComplete`（並處理 `onInterrupt`）才設定 `clickStartTime`；動畫期間格子不可點擊（沿用 `pointer-events-none` 或 `isGridReady` 判斷）。
- **驗收**：
  - [x] 動畫結束後立刻點中目標，記錄的反應時間 < 1 秒
  - [x] 動畫播放中點擊無效，不會記錄反應
  - [x] 分數公式本身不變

#### B03｜手機上大網格超出螢幕 ✅（`cfb8ebc`）
- **問題**：`getResponsiveSize()` 在手機版回傳固定 65 / 80 / 100px，沒有依螢幕寬度計算。375px 寬的手機，5 欄需要 389px、6 欄需要 470px，會溢出。
- **範圍**：`pages/task/game-grid.vue`
- **做法**：手機版也用 `(可用寬度 − (cols−1)×gap) / cols` 與高度上限取最小值，理想值仍用現有 65/80/100 當上限。必要時手機版縮小 `gridGap`（維持 8px 網格，例如 8px）。
- **驗收**：
  - [x] 375×667（iPhone SE）下 3×4、4×5、5×6、6×8 網格都完整顯示、不需水平捲動
  - [x] 桌機版尺寸行為不變
- **備註**：手機格子尺寸上限已於 B05 調整。6×8 在 iPhone SE 上斑塊縮為 46px（原設計 65px），與 D03 校準議題相關。桌機 1280×800 的 6×8 仍會超出畫面高度（既有問題，未處理）。

#### B04｜斑塊在 Retina 螢幕上模糊 🔶（`5f29387`）
- **問題**：canvas 的像素尺寸 = CSS 尺寸，沒有乘 `devicePixelRatio`，在 iPhone（3x）上被放大而模糊，直接影響視覺刺激。
- **範圍**：`components/GaborCanvas.vue`
- **做法**：畫布像素寬高 = `size × dpr`，CSS `width/height` = `size`；繪製時所有長度參數（frequency、sigma、邊緣淡出）依 dpr 換算，讓斑塊在 CSS 尺寸上的外觀不變。dpr 上限可設 3。必須維持 `ImageData` 直接寫入、不 readback。
- **驗收**：
  - [x] iPhone / Retina 螢幕上條紋邊緣清晰 — 已在 2x 螢幕確認畫布像素加倍；iPhone 實機 5×6 確認（Way，2026-10-14）
  - [x] 斑塊的條紋數量與大小（以 CSS px 看）跟修改前一致
  - [ ] 6×8 網格產生新題目時沒有明顯卡頓 — Mac 2x 實測全部重繪約 40 ms，**待 iPhone 實機確認**

#### B05｜手機上斑塊塞滿格子、被切成圓盤 🔶
- **問題**：斑塊的 sigma 與條紋間距是固定 px，不隨格子縮小。手機 80px 的格子裡斑塊被邊緣淡出切成圓盤，看起來很擠；桌機 150px 的格子則正常。
- **範圍**：`pages/task/game-grid.vue`（`GaborCanvas.vue` 未改）
- **做法**：
  - 以桌機各欄數的理想格子尺寸為基準（3 欄 185、4 欄 150、5 欄 130、6 欄 110）；格子比基準小時，sigma 等比縮小、頻率等比提高，條紋數量與外形和桌機一致。
  - 手機格子尺寸上限放大：3 欄 100 → 120、4 欄 80 → 90、5／6 欄 65 → 70；放不下時間距由 16px 縮為 8px（沿用 B03 的規則）。
- **驗收**：
  - [x] 402×874 的 4×5：斑塊為柔邊長橢圓、不再被切齊，無水平捲動
  - [x] 402×874 的 3×4：格子 118px，網格貼齊左右邊距，無捲動
  - [x] 其他網格、iPhone SE、深色模式 — 2026-10-12 於瀏覽器模擬 375×667／390×844／430×932 實測 3×4、4×5、5×6、6×8：格子全在畫面內、無水平或垂直捲動；斑塊在畫布外圈（半徑 0.42 以上）完全透明，沒有被切齊；深色模式版面相同、墨色為 `#E1E2EC`
  - [x] iOS 實機 — 5×6 網格斑塊外形正常，最細的格子（倍率接近 ×0.75）也看得清（Way，2026-10-14）；6×8 未實機確認
- **副作用**：手機上條紋比修改前細（4×5 約為原本的一半間距），6×8 的小格子可能偏細，待實機確認；`pxPerMm` 對手機實際條紋粗細的影響變小，之後若做校準（D03 的 a／b）需一併考慮。

#### B06｜iOS 實機一啟動就當機、停在黑畫面 ✅（`582b724`）
- **問題**：以 Xcode 27（iOS 27 SDK）建置後裝到 iPhone，App 啟動即中止，主控台訊息為「UIScene life cycle is required for apps built with this SDK」。Capacitor 8.3.4 產生的原生專案仍是舊的 AppDelegate 生命週期。
- **範圍**：`ios/App/App/AppDelegate.swift`、`ios/App/App/Info.plist`
- **做法**：新增 `SceneDelegate`（與 `AppDelegate` 放在同一個檔案，不必改 Xcode 專案檔），`Info.plist` 加上 `UIApplicationSceneManifest`，視窗仍由 `Main.storyboard` 建立。採用 scene 後，系統改把網址開啟與 Universal Link 交給 scene delegate，因此在 `SceneDelegate` 轉呼叫 Capacitor 的 `ApplicationDelegateProxy`，`gaborapp://login-callback` 才到得了 `appUrlOpen`。
- **驗收**：
  - [x] iPhone 實機可啟動並顯示登入頁（Way，2026-10-12）；iOS 26.5 模擬器同樣可啟動
  - [x] Google 登入後的回呼有送進 App（實機主控台確認）
  - [ ] 冷啟動時由網址開啟 App、Universal Link — **未驗證**（目前流程用不到）
- **備註**：實機建置需要在 Xcode 的 Signing & Capabilities 選 Team。Team ID 依 Way 的決定不進版控，`project.pbxproj` 的這項異動只留在本機，重新 clone 後要再選一次。

#### B07｜iOS 上 Google 登入後又回到登入頁 ✅（`582b724`）
- **問題**：回呼送達、`setSession` 也成功，但 App 重新載入後不認得登入狀態。原本以為只是模擬器的偶發問題。
- **原因**：在 `capacitor://localhost` 的 WebView 裡，`document.cookie` 的寫入會被直接丟掉。Supabase 模組把 session 存在 cookie，所以從來沒有存下來。以暫時的診斷紀錄在實機確認（每個時間點都是 `cookies=[]`），並在 iOS 26.5 模擬器用測試 cookie 重現。
- **範圍**：`capacitor.config.json`
- **做法**：啟用 Capacitor 內建的 `CapacitorCookies`，把 `document.cookie` 接到 iOS 原生的 cookie 儲存區。沒有新增套件。
- **驗收**：
  - [x] 模擬器：啟用前測試 cookie 讀不回來，啟用後讀得回來
  - [x] 實機：登入後 session cookie 有寫入，並進到準備頁（Way，2026-10-13）
  - [x] 實機：把 App 從背景滑掉再開仍是登入狀態（Way，2026-10-13）
- **後續（同日完成）**：
  - ✅ 登入 cookie 的保存時間由模組預設的 8 小時改為 400 天（`561658b`，`nuxt.config.ts` 的 `supabase.cookieOptions.maxAge`）。網頁版同樣適用；Safari 網頁版仍受 7 天上限限制。
    - [x] 超過 8 小時沒開 App 後仍保持登入（Way，2026-10-14 實機確認，隔天開啟仍是登入狀態）
  - ✅ 移除 `login.vue` 手動寫入的備援 cookie 與三行主控台 log（`2eab814`）。備援 cookie 沒有使用者資料，會蓋住 Supabase 自己寫的完整 session；其中一行 log 會印出含 token 的回呼網址。Way 於實機確認登入、冷啟動、個人頁皆正常。
  - Capacitor 在 Debug 版本自己的事件紀錄仍可能印出回呼網址；需要的話可在 `capacitor.config.json` 關閉，尚未處理。

#### B08｜iOS 登入成功後又播一次歡迎動畫 ✅（`24fb35a`）
- **問題**：登入後用硬跳轉（`window.location.href`）前往準備頁，WebView 整個重新載入並從首頁啟動，歡迎動畫重播一次才進準備頁。
- **範圍**：`pages/login.vue`
- **做法**：改為 App 內換頁（`router.push('/prepare')`）。硬跳轉原本是為了讓 WebView 重新讀到 cookie，B07 之後已不需要。網頁版登入走另一條路徑，不受影響。
- **驗收**：
  - [x] 實機：登入後直接進準備頁，不再播歡迎動畫；接著玩一局、個人頁資料正常；冷啟動時照常播歡迎動畫後進準備頁（Way，2026-10-13）

### 7.2 🟡 遊戲設計（需決策，先不要實作）

#### D01｜難度改成「依表現」自適應 🔶
- **現況**：等級只由累積 XP 決定，答錯也會拿 XP → 玩越久越難，跟表現無關。粗估每局約 200 XP，到 5×6 網格要一百多局、6×8 要近千局。
- **提案**：保留現有等級曲線當「起點」，局內再加 staircase：連對 2 題 → 局內難度 +1；答錯 1 題 → −1。（或：XP 依正確率加權）
- **待 Way 決定**：採用哪個方案？網格門檻是否下修？
- **決定（Way，2026-10-08）**：把「等級」和「難度」拆開。XP 等級照舊（進度、稱號，永不下降）；另存一個「能力難度」，由 staircase 調整並跨局保留。
- **實作（第一版）**：
  - Staircase（2-down-1-up）：連對 2 題難度 +2，答錯 1 題 −2，範圍 1–100（`useGameState.ts` 的 `STAIRCASE_STEP`）。
  - 每局從上一局結束時的能力難度開始；沒有紀錄時以 XP 等級當起點，既有玩家不會突然變簡單或變難。
  - 網格大小在一個階段內固定，於階段開始時由當下難度決定；第 2 階段原有的固定 +5 已移除（Way，2026-10-08），兩個階段連續使用同一條 staircase。對比、角度差、空間頻率逐題跟著難度變。
  - 能力難度存在 LocalStorage（`gabor_game_stats.difficultyLevel`）。第一版不同步雲端；2026-10-12 已加上雲端同步，見下方「後續」。
  - 分數公式、XP 公式、網格門檻未改。中途離開的局不會更新能力難度。
- **驗收**：
  - [x] 全對一局：難度每連對 2 題 +2（6 → 16），角度差與對比逐題依公式變化
  - [x] 全錯一局：難度每題 −2 並停在下限 1
  - [x] 下一局從上一局結束的難度開始；第 2 階段網格依當下難度決定
  - [ ] 實際遊玩的正確率是否落在 70–85%、步幅是否合適 — **待 Way 試玩後調整**
- **顯示能力難度（Way，2026-10-08）**：名稱統一為「訓練難度」。
  - 結算頁（`daily-goal.vue`）：三個指標下方一行「訓練難度 6 → 16」（本局開始 → 結束；無變化只顯示一個數字，無作答資料顯示 `--`）。採較小的單行樣式，因為再多一列大數字在 iPhone SE 會把按鈕擠出畫面。
  - 個人頁（`profile.vue`）：概覽區新增「訓練難度 16 / 100」。
  - [x] 375×667 結算頁按鈕完整在畫面內；個人頁手機與桌機寬度無溢出
  - [x] 深色模式、結算頁桌機版面 — 2026-10-12 實測：結算頁 375×667 深色與 1280×800 皆無捲動、按鈕在畫面內，「訓練難度 6 → 12」與三個指標左緣對齊；個人頁 375×667 深色與 1280×800 深色無溢出，文字為 on-surface／on-surface-variant
  - [x] iOS 實機 — Way 於 2026-10-14 試玩時在個人頁讀到「訓練難度 34」、同步實測時讀到 32，顯示正常；結算頁的「訓練難度 N → M」未特別確認
- **分數隨難度加成：暫不做**（Way，2026-10-08）。查過後分數的存在感很低：結算頁不顯示分數，每局分數與每日徽章等級都沒有畫面使用，分數只影響 XP（×0.05）、紀錄頁的歷史最高分、每日徽章 XP。改以顯示訓練難度讓玩家看到進步。
- **後續（未做）**：
  - ✅ 能力難度的雲端同步（Way，2026-10-12）。`game_stats` 新增 `difficulty_level`、`difficulty_updated_at` 兩欄，`increment_stats` 多收兩個選填參數（`supabase/migrations/20261012000000_sync_difficulty_level.sql`，Way 已於 2026-10-12 在後台套用）。
    - 難度會升也會降，不能累加或取較大值：以「最後設定的一方」為準，本機與雲端都用設定時間比較。伺服器會把時間壓在 `now()` 以內，避免時鐘快的裝置鎖住數值。
    - 尚未套用 migration 時，用戶端會改用舊參數重試，XP 等累加同步照常，難度暫時只留在本機；舊版用戶端呼叫新函式也照常運作。
    - 未登入時行為不變。整列 upsert 的後備路徑不含難度。
    - [x] 用模擬雲端驗證：新裝置讀回雲端難度；結算後送出難度與時間；較舊的時間不會蓋掉雲端；離線玩完後本機較新的值不被雲端舊值蓋掉，並在下次存檔送上去；雲端較新時採用雲端；函式為舊版時重試一次且不退回整列 upsert
    - [x] 套用後以未登入身分從 App 查詢確認（2026-10-12）：兩個新欄位查得到；帶新參數與只帶舊參數的呼叫都找得到函式且沒有多載衝突；匿名呼叫被拒絕（42501）
    - [x] 以兩台裝置登入實測（Way，2026-10-14，iPhone App＋網頁 localhost）：手機玩完雲端難度 38 → 48；網頁接著玩完，雲端改為網頁結束時的 32；手機重開後個人頁顯示 32
    - 已知限制：比較依賴裝置時鐘，時鐘慢的裝置剛玩完的難度可能輸給另一台較早的紀錄。
    - 已知限制（2026-10-14 實測時觀察到）：一台裝置開著、沒有重新讀取雲端時，會從它手上的舊難度開局。實測中網頁從 38（而不是手機剛升到的 48）開始，玩完後以較新的時間把雲端改成 32，手機那局升上去的難度因此不算數。開局前重新讀取雲端難度可解決，但實際上很少同時開著兩台裝置輪流玩，暫不處理（Way，2026-10-14）。
  - ✅ 成就「神準之眼」門檻由 5000 降為 3500（Way，2026-10-12）。原門檻拿不到：滿分 5000 需要 10 題反應時間皆為 0，實際全對約 4,200 分。3500 相當於 10 題全對且平均反應 1.5 秒內，或錯 1 題但平均約 1.1 秒內。計分公式未改。已實測最高分 3499 為未解鎖、3500 為解鎖。
  - ✅ 每日徽章的級距由每 500 分一級拉寬為每 700 分一級（Way，2026-10-12）：等級 = `floor(分數/700)+1`，2800 分以上才是 5 級。原本 2000 分就滿級，幾乎每局固定 +50 XP。徽章 XP 仍是每局都給（等級 ×10），每天只保留當日最高等級；徽章等級目前沒有畫面顯示。已實測一局 2,485 分得到 4 級、+40 XP（舊規則為 5 級、+50）。staircase 會讓每局表現趨於接近，鑑別度的改善有限。
  - ✅ 個人頁概覽區下方加一段說明（Way，2026-10-12）：「等級隨累積經驗提升，不會下降。訓練難度則依每次作答的表現升降，決定題目的難易。」已實測 375×667 與 1280×800 皆為兩行、無溢出，深色模式文字為 on-surface-variant。

#### D02｜答錯的處理 ✅
- **原況**：答錯可一直點到對，亂點也能過關，只影響正確率。
- **選項**：(a) 答錯直接換下一題並記為錯；(b) 答錯扣分；(c) 維持現狀。
- **決定（Way，2026-10-08）**：採 (a)。答錯播放錯誤回饋（音效、震動、晃動）並標示正確的格子後換下一題，進度條照常前進；每局固定 10 次作答，正確率 = 答對題數 / 10。分數公式不變，答錯該題得 0 分。
- **驗收**：
  - [x] 答錯後不能重選，晃動結束即換下一題；回饋期間重複點擊無效
  - [x] 每階段 5 題作答完（不論對錯）即進入階段轉場／結算
  - [x] 結算的 `correct_count + incorrect_count` = 10
- **回饋節奏（Way，2026-10-08 確認）**：
  - 答錯：點錯的格子晃動後，正確的格子亮出光暈（沿用答對的 primary 光暈）、其餘格子在 0.5 秒內淡到 30%，共停留 1.6 秒再換題（`REVEAL_DURATION_MS`）。
  - 答對：目標格放大並亮著光暈停留 0.8 秒後才縮小消失並換題（`CORRECT_HOLD_MS`）。
  - [x] 答錯時光暈出現在正確的格子、其餘格子淡出，換題後全部恢復
  - [x] 手機版面、深色模式 — 2026-10-12 於 375×667 深色模式實測：答錯後只有正確的格子亮光暈、其餘 11 格淡出，重複點擊不計入，約 3 秒後換題並全部恢復；整局（含階段轉場、3×4 → 4×5）可走完到結算頁
  - [x] iOS 實機上的觀感（光暈、淡出、停留時間是否合適）（Way，2026-10-14）

#### D03｜螢幕校準 ✅
- **原況**：`pxPerMm` 寫死 6.3，沒有校準 UI；每格頻率隨機 ×0.28–0.66，擾動幅度大於難度曲線本身的變化。
- **選項**：(a) 設定頁加「拿信用卡對尺寸」校準；(b) 依裝置型號預設；(c) 縮小頻率擾動範圍。
- **決定（Way，2026-10-08）**：採 (c)。頻率擾動 ×0.28–0.66 → ×0.40–0.55（平均值幾乎不變），對比擾動 ×1.0–1.22 → ×1.0–1.10，目的是降低單題難易的運氣成分，讓 D01 的 staircase 訊號乾淨一點。sigma、相位擾動未改。
- **未做**：(a) 校準 UI、(b) 依裝置預設。`pxPerMm` 仍寫死 6.3；斑塊大小跟著版面縮放、觀看距離未知，單獨校準 px/mm 換不到真正的一致性，暫緩。
- **驗收**：
  - [x] 出題參數的頻率倍率落在 0.40–0.55
  - [x] 畫面觀感（格子是否變得太像）— 由 D04 取代：粗細擾動已放寬為 ×0.25–0.75，並由 Way 實機確認（2026-10-14）。對 staircase 的影響併入 D01 正確率觀察

#### D04｜實機試玩後的數值調整 ✅（`a458399`、`742b417`）
- **回饋（Way，2026-10-14，iPhone 實機，5×6 網格）**：條紋顏色太淡、格子之間粗細太像、難度偏高。
- **決定（Way，2026-10-14）**：先改對比，接著放寬粗細擾動，再把角度差放大；staircase 步幅待試玩後再決定。
- **做法**：對比公式由 `max(0.03, 0.94^(level-1))` 改為 `max(0.25, 0.97^(level-1))`（`useGameState.ts`）。難度 20 由 31% → 56%、30 由 17% → 41%、44 由 7% → 27%，約難度 47 起固定在 25%；高難度改由角度差與網格大小拉開。角度差、空間頻率、網格門檻、staircase、計分未改。
- **驗收**：
  - [x] 實機上 5×6 網格的條紋是否夠清楚、難度是否合適（Way，2026-10-14）
- **粗細擾動**：頻率倍率由 ×0.40–0.55（D03）放寬為 ×0.25–0.75（`game-grid.vue`，Way 指定），比原始值 ×0.28–0.66 更寬；最粗與最細的比例由約 1.4 倍變為 3 倍，平均值由 0.475 變為 0.50（條紋平均略細）。中途試過 ×0.33–0.60，未裝到實機就改為此值。sigma、相位、對比擾動未改。
  - 代價：單題難易受運氣影響變大，staircase 的訊號會比 D03 時吵。
  - [x] 出題參數的頻率倍率落在 0.25–0.75（瀏覽器模擬）
  - [x] 實機上格子的粗細變化合適（Way，2026-10-14，iPhone 實機 5×6）
- **角度差**：粗細放寬後 Way 回饋「有點太難，角度變化要明顯一點」。角度差的衰減係數由 0.95 放慢為 0.97（`useGameState.ts`），起始 30°、下限 2° 不變。難度 20 由 11.3° → 16.8°、30 由 6.8° → 12.4°、44 由 3.3° → 8.1°，約難度 90 才到下限（原為 54）。
  - [x] 難度 30 的目標與干擾項角度差為 12.4°（瀏覽器模擬）
  - [x] 實機上角度差是否夠明顯、難度是否合適 — Way 確認可以，當時訓練難度 34（角度差約 11.0°、對比 37%）（2026-10-14）
- **未做**：答錯降幅（−2 → −3 或 −4）。角度差調整後難度已合適，暫不改 staircase 步幅（2026-10-14）。

### 7.3 🟢 P1：資料同步

#### S01｜多裝置存檔互相覆蓋 ✅（`f1ebdc0`）
- **問題**：`saveStats()` 整列 upsert `game_stats`，兩台裝置輪流玩，後存者覆蓋先存者的 XP / 場次。
- **做法（建議）**：XP、場次、訓練時間改成在 Supabase 端累加（RPC，例如 `increment_stats(xp, minutes, sessions)`），或由 `game_sessions` 重新計算。需要新增 SQL migration，**Way 需在 Supabase 後台套用**。
- **驗收**：
  - [x] A、B 兩裝置各玩一局後，雲端 XP = 兩局總和 — Way，2026-10-14，iPhone App＋網頁 localhost 登入同一帳號。網頁先讀到雲端（XP 25550、場次 148）後不重新整理；手機玩一局，雲端變為 25768／149；網頁再以舊資料玩一局，雲端為 25906／150（= 25550 + 218 + 138），訓練分鐘 185 → 187。`game_sessions` 兩筆皆有寫入且不重複
  - [x] 未登入時行為不變
- **實作**：採 `increment_stats` RPC（`supabase/migrations/20261007000000_increment_stats.sql`，Way 已於 2026-10-07 在後台套用）。RPC 不存在時自動退回整列 upsert。最高分、最長連續取較大值；徽章合併。
- **已知限制**：RPC 成功但回應遺失時，下次存檔可能重複加一次。
- **後續：離線紀錄被雲端舊值覆蓋（2026-10-14 修正）**：離線取得的最高分／徽章／連續天數，原本在同步前重開 App 會被雲端舊值蓋掉（已在網頁版重現：本機最高分改為 9999 後重新整理，變回雲端的 3520，徽章也消失）。
  - 做法：`loadStats` 讀回雲端時，若本機資料屬於同一個帳號，`applyCloudRow` 用與 `increment_stats` 相同的規則合併：最高分、最長連續取較大值；徽章逐日取較高一級；本機的最後遊玩日期較新時保留本機的目前連續天數。合併後的值在下一次結算由 `saveStats()` 送上雲端。訪客身分玩的本機資料維持原本處理（雲端已有資料列時以雲端為準）。不需改 DB。
  - [x] 本機較好的值（最高分、最長連續、較新的日期與目前連續、雲端沒有的徽章）重新整理後保留；同一天雲端徽章較高時取雲端
  - [x] 雲端較好的值仍會蓋過本機
  - [x] 本機沒有擁有者紀錄（訪客資料）時行為不變
  - [x] 型別檢查沒有新增錯誤；E2E 主流程桌機與手機皆通過
  - 以上在網頁版登入狀態下改本機資料模擬，載入不會寫雲端，測完已還原。未在 iPhone 實際斷網破紀錄測試。

#### S02｜上傳失敗的場次會遺失 ✅（`a839901`）
- **做法**：`recordSession` 失敗時放進 LocalStorage 待上傳佇列，下次 `loadStats` 或下一局結算時重送。
- **驗收**：
  - [x] 斷網結算一局 → 恢復網路後再開 App，雲端出現該筆紀錄且不重複 — Way，2026-10-14，iPhone 飛航模式。08:37 斷網結算的那局在重開 App 後補傳，`created_at` 為結算當下（08:37:44）、只有一筆
  - [x] 斷網那局的 XP／場次／訓練分鐘沒有遺失 — 重開後 `game_stats` 仍為 25906／150（增量留在本機）；下一局（有網路）結算後一起送出，變為 26283／152、訓練分鐘 187 → 189，`game_sessions` 無重複
- **行為說明**：重開 App 時只補傳場次，XP 等累計的增量要等該裝置下一局結算才會送上雲端；在那之前，其他裝置看到的雲端累計會暫時少這一局。

#### S03｜欄位語意不清 ✅（`4427b29`）
- `game_stats.consecutive_days` 實際存的是「最長連續天數」。已在 `database.types.ts` 與 `useGamePersistence.ts` 加註解；是否改欄位名稱另議（要動 DB）。

### 7.4 ⚪ P2：清理與一致性

| ID | 項目 | 檔案 | 狀態 |
| --- | --- | --- | --- |
| C01 | 時間讀不到時顯示假的「323 秒」，改成顯示 `--:--` | `pages/daily-goal.vue` | ✅ `4b995be` |
| C02 | `navigator.vibrate` 在 iOS 無效，改用 `@capacitor/haptics`（Web 時 fallback） | `pages/task/game-grid.vue` | ✅ `f4c3c2c`（iOS 實機震動已確認，Way，2026-10-14） |
| C03 | 移除未使用的設定：`brightnessLevel`、`gaborTheme`；GaborCanvas 的 `primaryColor` prop（`noiseVolume` 有被 `useAudio.ts` 使用，保留） | `useAppSettings.ts`、`GaborCanvas.vue`、呼叫端 | ✅ `79cd321` |
| C04 | 離開確認框、設定頁的 `rounded-lg` 改成符合規範；確認框標題改用 typography class | `game-grid.vue`、`settings.vue` | ✅ `000dd84`（依決定只改確認框兩顆按鈕；設定頁與標題不改） |
| C05 | `SelectButton` 寫死的 `#695D40`、NavigationRail 的 `text-white` 改用既有 token | `SelectButton.vue`、`NavigationRail.vue` | ✅ `8e103e5`（`SelectButton` 無任何頁面使用，已於 `3f769b8` 刪除） |
| C06 | 斑塊顏色 hex 重複寫在兩處，抽成共用（或讀 CSS 變數） | `game-grid.vue`、`TutorialCarousel.vue` | ✅ `f966927`（抽成 `useGaborAppearance`） |
| C07 | 網格格子改成 `<button>`，加 `aria-label`；桌機支援方向鍵＋Enter 選擇 | `game-grid.vue` | ✅ `8132894`（方向鍵＋Enter／空白鍵；標籤只描述位置；未以螢幕報讀器實測） |
| C08 | `params?: any` 補上型別 `GaborParams` | `GaborCanvas.vue`、`game-grid.vue` | ✅ `798c330`（未跑型別檢查，專案未安裝 `vue-tsc`） |
| C09 | `dist` symlink 指向別的專案（`gabor-app-wireframe-demo`），改指向本專案 `.output/public` 或刪除 | repo 根目錄（**請 Way 手動處理**） | ✅ 已由 Way 於 2026-10-08 刪除（不在版控內，無 commit） |
| C10 | `ios/` 被 `.gitignore` 排除，評估是否納入版控 | `.gitignore`（**需決策**） | ✅ `201da74`（納入 20 個原生專案檔；建置產物與 `cap sync` 產生的檔案仍排除；未從乾淨 clone 實際建置驗證） |
| C11 | 整併文件：README、PRD、DESIGN 保留；GEMINI.md、`.gabor_app_wireframe_...md` 過時內容移除或合併 | 根目錄文件 | ✅ `b7b2a52`（刪除 `AGENTS.md`、`GEMINI.md`，值得保留的內容併入 `CLAUDE.md`；線框稿規格已移除；README 僅修正連結） |

### 7.5 🚀 上架 App Store 前（2026-10-14 盤點）

Way 的決定（2026-10-14）：訪客模式與 Apple 登入都做；訓練提醒先拿掉；只支援 iPhone、只開直向；App 名稱與 Bundle ID 待定；以 iOS App 為主，網頁版維持上線（`gabor-app.vercel.app`，Vercel 專案 `gabor-app` 連 GitHub `main`，push 後自動部署）但不另外開發（Way，2026-10-15 釐清；原寫「不上線」不正確）。

| ID | 項目 | 原因 | 狀態 |
| --- | --- | --- | --- |
| R01 | 移除設定頁的「訓練提醒」區塊（只有畫面、沒有通知功能） | 審核準則 2.1／2.3：功能不完整 | 🔶 已移除（`settings.vue`）；375×812 淺色／深色與桌機版面已在瀏覽器確認，iOS 實機待確認。同頁的「聯絡我們」也沒有動作，依 Way 決定併入 R06 處理 |
| R02 | 只支援 iPhone、只開直向（`TARGETED_DEVICE_FAMILY = 1`、`Info.plist` 方向只留 Portrait） | iPad 與橫向版面未測；支援 iPad 需 iPad 截圖並會被以 iPad 審核 | 🔶 已改（`project.pbxproj` 兩個設定檔、`Info.plist` 移除橫向與 iPad 方向）；模擬器建置成功，產出的 `UIDeviceFamily` 只有 1、方向只有 Portrait。實機旋轉鎖定待確認。iPhone 專用 App 仍可在 iPad 以相容模式執行 |
| R03 | 訪客模式：登入頁加「先不登入」，未登入可完整遊玩（資料只存本機），之後登入時沿用現有規則合併 | 準則 5.1.1：核心功能不需帳號時不應強制登入；也方便審核 | 🔶 已做，見下方 |
| R04 | Sign in with Apple（Web 與 iOS），沿用 Google 的 implicit flow 與 `gaborapp://login-callback` | 準則 4.8：提供第三方登入時必須同時提供 Apple 登入 | 待做（需 Way 在 Apple Developer 與 Supabase 後台設定） |
| R05 | App 內刪除帳號：刪除 auth 使用者與 `game_stats`、`game_sessions`，並清空本機資料 | 準則 5.1.1(v) | 🔶 已做並套用 migration，見下方；待實際刪除測試 |
| R06 | 隱私權政策（與服務條款）：公開網址，登入頁與設定頁可連到；設定頁「聯絡我們」改為開啟 email 或支援網頁（Way，2026-10-14），與 App Store Connect 的支援網址共用 | App Store Connect 必填；登入頁已提到但沒有連結 | 🔶 已部署到 `gabor-patch.vercel.app`，App 內連結已做，見下方；聯絡信箱已補，待重新部署 |
| R07 | App 顯示名稱與 Bundle ID（原為 `gabor-app`／`gabor.app`，Bundle ID 第一次上傳後不能改） | 上架必填 | 🔶 已改為「小波」（英文 Wavelet）／`online.vvayhuang.wavelet`，模擬器建置與啟動成功，支援頁已重新部署；App 內 Logo、側邊欄圖示與 favicon 已換新圖像，見下方 |
| R08 | 後台設定：Google OAuth 同意畫面發布為正式版、Supabase 方案（免費方案閒置一週會暫停）、App Store Connect 資料（截圖、描述、隱私問卷、審核備註） | 審核人員需能登入；上線後服務需持續可用 | ⏸ 請 Way 手動處理 |

**R03 訪客模式（2026-10-14）**：
- 登入頁加「先不登入，直接開始」，選了之後在本機記訪客標記（`gabor_guest_mode`，`useGuestMode.ts`）。設定頁對訪客顯示「登入」（前往登入頁）而非「登出」；登入成功或登出時清掉標記，登出後回到登入頁。
- 訪客玩過再登入：~~（Way 選 B）登入新帳號時帶入訪客的累計與每局紀錄~~。2026-10-15 Way 改為只分「登入」與「未登入」兩種：登入後一律只用帳號的紀錄，訪客紀錄不帶進任何帳號，登入成功時從本機清除（`useGamePersistence.ts` 的 `loadStats`，本機資料沒有擁有者時與別的帳號資料同樣處理）。理由：新帳號與舊帳號規則不一致、使用者看不出差別，且審核不要求搬移。登入頁在本機有訪客紀錄時，按 Google 登入前先跳確認框說明紀錄不會保留（`login.vue`）。支援頁 `site/index.html` 的常見問題同步改寫（需重新部署 Vercel）。
  - [x] 瀏覽器：有訪客紀錄時按 Google 登入跳出確認框（手機尺寸淺色／深色），取消後紀錄仍在；型別檢查無新增錯誤，E2E 主流程桌機與手機皆通過
  - [x] iOS 實機（2026-10-15，Way）：訪客玩一局 → Google 登入 → 提示 → 繼續登入，紀錄為帳號原本的、訪客紀錄未帶入
  - [x] 支援頁重新部署到 Vercel（2026-10-15，production `dpl_8hrkzZgau66DrhuJwMvRfKALq9hr`）：`/`、`/privacy`、`/terms`、`/style.css` 皆回 200，內容與 `site/` 完全相同
- 開 App 的去向改為（2026-10-15，Way 決定）：未登入（包含選過「先不登入」的訪客）每次都先到登入頁重新選擇，訪客標記不再影響啟動去向；本機留有 Supabase session cookie 就進準備頁，即使啟動時連網驗證失敗也一樣（原本驗證失敗會先停在登入頁，之後背景刷新成功又自動跳走）。改在 `index.vue`。下方 2026-10-14 測試中的「重新啟動直接進準備頁」已不適用。
  - [x] 瀏覽器：有訪客標記 → 登入頁，按「先不登入」→ 準備頁；有過期 session 且模擬斷網 → 準備頁；無 session → 登入頁。型別檢查無新增錯誤，E2E 主流程桌機與手機皆通過
  - [x] iOS 實機（2026-10-15，Way）：登入 → 登出 → 先不登入 → 重開回登入頁、個人頁不再閃現舊頭像；已登入重開與飛航模式啟動進準備頁；點隱私權連結切回仍在登入頁
- iOS 登出後舊 session 復活（2026-10-15 修正）：`CapacitorCookies` 把 `document.cookie` 轉到原生 cookie jar，Supabase 登出時以 `Max-Age=0` 刪除 session cookie 只清掉 jar，WebView 自己的 cookie store 仍留著舊 session，重開 App 後又被同步回 jar，於是登出的使用者重開會以舊帳號身分進準備頁（個人頁閃現舊頭像，之後 `getUser` 失敗才清掉）。新增 `app/plugins/supabase-cookie-cleanup.client.ts`：原生環境收到 `SIGNED_OUT` 時，對 session cookie 與 `.0`–`.4` 分段先 `CapacitorCookies.setCookie` 空值再 `deleteCookie`（`deleteCookie` 只刪 jar 裡找得到的 cookie，jar 已被清掉時直接刪不到 WebView 那份）。`index.vue` 的啟動檢查也只認有值的 session cookie。
  - [x] iOS 模擬器：寫入假 session 後 `signOut`，未修正時重開 App 舊 session 復活並進準備頁；修正後兩份 cookie 檔都清空、重開進登入頁。單獨呼叫 `deleteCookie` 無效（WebView 那份仍在）
- [x] 全新瀏覽器（未登入）手機 375×667 與桌機 1280×800：啟動 → 登入頁 → 先不登入 → 準備頁；重新啟動直接進準備頁；設定頁只有「登入」；點登入回到登入頁。登入頁淺色與深色版面正常，主控台無錯誤
- [x] 已登入的網頁版：設定頁仍為「登出」，載入資料與雲端一致；型別檢查無新增錯誤；E2E 主流程桌機與手機皆通過
- ~~訪客玩幾局後登入新的 Google 帳號：累計與每局紀錄都帶進帳號~~（2026-10-15 取消搬移，不需實測）
- [x] iOS 實機（2026-10-15，Way；見上方開 App 去向與 session 復活兩項）

**R03 後續：Google 登入到一半回到 App，按鈕卡在停用（2026-10-19 修正）**：
- 現象（Way 實機回報）：按 Google 登入後跳到 Safari，沒登完就切回 App，「Continue with Google」與「先不登入，直接開始」兩個按鈕都停在 disabled，只能重開 App。
- 原因：`login.vue` 原生環境按下登入時把 `loading` 設為 true，之後只有收到 `gaborapp://login-callback` 或發生錯誤才會恢復；中途切回 App 時沒有任何事件會恢復。
- 修正：原生環境監聽 `@capacitor/app` 的 `resume`，回到前景就把 `loading` 恢復為 false；處理 deep link 回呼時再設回 true，避免 `setSession` 進行中又被按一次。
- [x] iOS 模擬器（iPhone 17 Pro Max）：修正前重現按鈕卡在停用；修正後同樣步驟回到 App，兩個按鈕都可按，「先不登入」可進準備頁；型別檢查未回報 `login.vue` 錯誤
- [x] iOS 實機（2026-10-19，Way）：完整 Google 登入後正常進準備頁；登入到一半切回 App，兩個按鈕都可按

- `supabase/migrations/20261014000000_delete_my_account.sql`：`delete_my_account()`（security definer）只刪除 `auth.uid()` 自己的 `game_sessions`、`game_stats`、`profiles` 與 auth 使用者；匿名不可呼叫。
- 後台查詢結果（2026-10-14）：`game_stats`、`game_sessions` 的外鍵指向 `profiles`，`profiles` 再指向 `auth.users`；`profiles` 由 `on_auth_user_created` trigger 在註冊時建立，程式碼本身沒有使用。函式依「場次、統計 → profiles → 使用者」的順序刪除，不依賴外鍵是否連帶刪除；任何一步失敗整個函式回復。
- 設定頁：登入的使用者在「登出」下方有「刪除帳號」，確認框說明會永久刪除、無法復原。刪除成功後只清本機 session（`signOut({ scope: 'local' })`）、丟掉該帳號待補傳的場次、清空本機資料與訪客標記，回到首頁 → 登入頁。失敗時在確認框顯示錯誤，資料不動。
- 同時把登入頁標題由「登入以開始訓練」改為「選擇開始方式」（R03 後續，Way 同意）。
- [x] 已登入網頁版 375×812 淺色／深色與桌機：按鈕位置、確認框外觀正常，「取消」關閉確認框且資料不變；未登入時不顯示「刪除帳號」；型別檢查無新增錯誤
- [x] Way 在 Supabase 套用 migration（2026-10-14，含刪除 `profiles` 的版本；`prosecdef = true`）
- [x] 實際刪除一個測試帳號（2026-10-19，Way，iOS App）：刪除後回到登入頁，重開 App 仍在登入頁；Supabase 上 `game_stats`、`game_sessions`、auth 使用者都已刪除
- 注意：R04 加上 Apple 登入後，刪除帳號時還需撤銷 Apple 的授權（Apple 的要求），屆時再補。

**R06 隱私權政策、服務條款、支援頁（2026-10-15）**：
- 決定（Way）：放在 Vercel 的小靜態頁（不用 GitHub Pages，另開專案 `gabor-patch`，與網頁版 App 分開）；服務條款一起做；聯絡信箱先留空位，之後補。
- `site/`：`index.html`（支援頁，含聯絡方式與常見問題，也作為 App Store Connect 的支援網址）、`privacy.html`、`terms.html`、共用的 `style.css`（沿用 MD3 色彩，支援深色模式），`vercel.json` 開啟 `cleanUrls`，網址為 `/`、`/privacy`、`/terms`。三頁的聯絡信箱皆為 `[聯絡信箱待補]`（HTML 內標 `TODO(R06)`）。
- 隱私權政策依目前實作撰寫：不登入時資料只在本機；登入後蒐集 Google 提供的 email／名稱／大頭貼、每局紀錄與累計統計，存於 Supabase；無廣告、無追蹤與第三方分析；可在設定頁刪除帳號。服務條款註明非醫療用途。App 名稱原暫用「Gabor Patch」，R07 定案後已改為「小波」（見 R07）。
- App 內：網址集中在 `app/utils/links.ts`（暫定 `https://gabor-patch.vercel.app`，部署後依實際網域修改）。登入頁的「服務條款」「隱私政策」改為連結；設定頁「客服」區的「聯絡我們」改開支援頁，並新增「隱私權政策」「服務條款」兩列。iOS 上外部網址由 Capacitor 交給 Safari 開啟，未新增套件。
- [x] 三個靜態頁在 375×812 淺色／深色無水平捲動（本機 `python3 -m http.server` 預覽）
- [x] 設定頁 375×812 淺色、桌機深色：三列樣式與原本「聯絡我們」一致，連結正確；登入頁輸出的 HTML 含兩個連結；型別檢查在修改的檔案沒有錯誤
- [x] 部署到 Vercel（2026-10-15，team `vvayhuangs-projects` 的新專案 `gabor-patch`，以檔案直接上傳、未連 Git，production）：`https://gabor-patch.vercel.app` 的 `/`、`/privacy`、`/terms` 皆回 200、不需登入，內容與 `site/` 完全相同。之後修改內容要重新部署
- [x] 補上聯絡信箱（2026-12-30）：三頁皆為 `jyunwayhuang+app@gmail.com`，`mailto:` 連結的加號編碼為 `%2B`；`gabor-patch` 需重新部署後線上才會更新
- [ ] 登入頁的連結外觀（瀏覽器已登入會被導走，未實際看到畫面）；iOS 實機點連結會開 Safari
- 政策與條款的適用範圍包含 iOS App 與網頁版（2026-10-15，Way 同意）：開頭註明兩者並附網頁版網址，「本 App」改為「本服務」，補上網頁版資料存在瀏覽器、可清除網站資料的說明。網頁版的登入頁與設定頁和 App 是同一份程式碼，R06 的連結會在 push 後隨網頁版自動部署出現。
- 注意：R04 加上 Apple 登入後，隱私權政策與服務條款要補上 Apple 登入的說明。

**R07 App 名稱與 Bundle ID（2026-10-16，Way 決定）**：
- 名稱：中文「小波」、英文「Wavelet」；Bundle ID：`online.vvayhuang.wavelet`（`project.pbxproj` 兩個設定檔、`capacitor.config.json` 的 `appId`；`appName` 改為「小波」）。URL scheme `gaborapp://` 未改。
- 顯示名稱：`Info.plist` 的 `CFBundleDisplayName` 為「小波」，另加 `en.lproj`／`zh-Hant.lproj` 的 `InfoPlist.strings`（en = Wavelet、zh-Hant = 小波），`project.pbxproj` 加入 `InfoPlist.strings` variant group 與 `knownRegions` 的 `zh-Hant`。
- 圖示：`AppIcon.appiconset` 改用 `AppIcon-1024.png`（淺色）、`AppIcon-1024-dark.png`（`luminosity: dark`）與 `AppIcon-1024-tinted.png`（`luminosity: tinted`），刪除舊的 `AppIcon-512@2x.png`。淺色與深色圖在 2026-10-16 換成新版，同日補上著色版。
- 網頁版與支援頁：`nuxt.config.ts` 的 title、`NavigationRail.vue` 的名稱、`site/` 三頁改為「小波」，隱私權政策與服務條款開頭寫「小波（Wavelet，以下稱「本服務」…）」。
- [x] 模擬器（iPhone 17 Pro，iOS 27.1 SDK，系統語言繁中）：建置成功；產出的 `Info.plist` Bundle ID 與名稱正確、`en.lproj`／`zh-Hant.lproj` 內容正確、`Assets.car` 含 AppIcon 的一般與深色版本；App 啟動到登入頁，主畫面顯示新圖示與「小波」
- [x] 補上著色版後重新建置（同一台模擬器）：建置成功，`Assets.car` 含 AppIcon 的一般、深色（`UIAppearanceDark`）與著色（`ISAppearanceTintable`）三個版本；App 可啟動，主畫面顯示新版波浪斑塊圖示與「小波」
- [ ] 主畫面深色與著色圖示：模擬器切到深色外觀後主畫面圖示未切換（系統 App 的圖示也沒變，應是模擬器主畫面圖示樣式設定），待實機確認
- [ ] 英文系統顯示「Wavelet」待確認
- [x] 支援頁重新部署到 Vercel（2026-10-16，production `dpl_Bebnvps93W1ZXUa9mEjyhExpwwgR`）：`/`、`/privacy`、`/terms`、`/style.css` 皆回 200，內容與 `site/` 完全相同
- App 內與網頁的品牌圖像（2026-10-16，Way 要求）：
  - 桌機側邊欄（`NavigationRail.vue`）的「G」方塊換成 App 圖示（`public/app-icon.png`／`app-icon-dark.png`，128px，依 `.dark` 切換）。注意 Vue scoped CSS 的 `:global(.dark) .x` 會被編譯成只剩 `.dark`，要寫成 `:global(.dark .x)`。
  - `Logo.vue`（歡迎動畫、結算頁）由兩個圓環換成 `app/assets/logo.svg` 的五條波浪線（200×200，`stroke="currentColor"`）；歡迎動畫只對外層容器做透明度與縮放，不依賴 Logo 形狀，Logo 變高（200×155 → 200×200）不影響版面。
  - favicon（`public/favicon.svg`／`favicon.ico`）由新版 App 圖示產生，並裁掉外圈 16%、提高對比，讓 16px 分頁圖示的條紋清楚；SVG 依 `prefers-color-scheme` 切換淺色／深色。
  - [x] 瀏覽器：側邊欄圖示桌機淺色／深色；歡迎頁與結算頁 375×812 淺色／深色（動畫固定在顯示狀態後截圖）；favicon 16px、32px 放大比對；主控台無錯誤
  - [ ] iOS App 需 `npm run generate && npx cap sync ios` 後才會看到新 Logo，實機觀感待確認
- 注意：新 Bundle ID 會被當成另一個 App 安裝，舊的 `gabor-app` 要手動刪除；Apple Developer 需註冊新 App ID（Sign in with Apple 等能力在 R04 時設定在這個 ID 上）。

**R08 不需付費帳號的上架準備（2026-10-19）**：
- App Store 名稱（2026-12-28，Way 同意）：「小波」已被別的 App 使用，商店名稱改用「小波：視覺專注訓練」；手機主畫面仍顯示「小波」。要等在 App Store Connect 建立 App 時才能確定可用。
- 背景：沒有加入 Apple Developer Program 就不能上傳 App Store Connect 或 TestFlight，R04（Apple 登入）也要付費帳號；Way 決定暫不付費，先做其餘準備。只要保留 Google 登入，準則 4.8 仍要求 R04，付費後優先做。
- `ios/App/App/PrivacyInfo.xcprivacy`（加入 `project.pbxproj` 的 Resources）：檢查過 `AppDelegate.swift` 與 `@capacitor/app`、`haptics`、`keyboard`、`status-bar` 的原生程式碼，都沒有用到需申報理由的 API，Capacitor 核心附帶的清單也是空的，因此 `NSPrivacyAccessedAPITypes` 為空。蒐集的資料依隱私權政策申報：電子郵件、姓名、使用者 ID、遊戲內容，皆與身分連結、用於 App 功能、不用於追蹤。
- `Info.plist` 加 `ITSAppUsesNonExemptEncryption = NO`（只用 HTTPS），每次上傳不必再回答出口加密問題。
- `appstore/listing.md`：App Store Connect 資料草稿（名稱、副標題、繁中與英文描述、關鍵字、類別建議、App 隱私問卷對照、審核備註）。描述避免醫療宣稱。
- `appstore/screenshots/`：6.9 吋（iPhone 17 Pro Max 模擬器，1320×2868）8 張，訪客模式拍攝，JPEG 無透明通道。2026-11-02 全部重拍，結果頁數據來自 Way 實際玩的一局（成功率 70%、平均反應 0.58 秒）。`08-game-dark.jpg` 於 2026-12-28 重拍（進度條底色已可見）。
- [x] 模擬器（iPhone 17 Pro Max，iOS 26.5，iOS 27.1 SDK）：建置成功，App 內含 `PrivacyInfo.xcprivacy`，`Info.plist` 的 `ITSAppUsesNonExemptEncryption` 為 false；App 可正常遊玩一局
- [x] 結果頁截圖重拍（2026-11-02），不再是 10.73 秒的不自然數據
- [ ] 紀錄頁截圖只有一天的紀錄，日曆偏空，可在累積幾天後重拍
- 觀察（2026-11-02，模擬器）：按「開始」進入訓練時 WebContent 當機一次，當機位置在 JavaScriptCore 的 DFG 編譯器，WebView 重新載入也失敗而停在白畫面；重開 App 後恢復，本機資料未遺失，之後未再發生。未在實機重現，原因未確認。
- 觀察（2026-11-02）：深色模式訓練頁看不到進度條底色（`ProgressIndicators.vue` 的 `bg-surface-dim` 與背景幾乎同色）。已修正（`4023500`）。
- [ ] 隱私清單與隱私問卷要等第一次上傳後，在 App Store Connect 確認沒有警告
- 觀察：訪客沒有頭像時，個人頁從 `api.dicebear.com` 載入預設頭像（`profile.vue:21`），與隱私權政策「無第三方服務」的說法不完全一致。已改成 App 內建圖片（`d8e858b`）。

**上架前實測**（R 項目完成後，用 TestFlight／Release 版本）：
- [ ] 全新安裝的新帳號：教學 → 第一局 → 雲端建立資料列（目前所有實測都是既有帳號）
- [ ] 全新安裝的完整流程：登入、玩一局、殺掉 App 再開
- [ ] 登出後換另一個帳號登入，不會帶到前一個帳號的資料
- [ ] 登入中途取消或斷網，不會卡在空白畫面
- [ ] 訪客模式、Apple 登入、刪除帳號（R03–R05）
- [ ] iPhone 深色模式、小尺寸機型；6×8 網格（B04、B05）

---

## 8. 執行順序建議

1. ✅ **第一批（P0）**：B01 → B02 → B03 → B04（每項一個 commit）
2. ✅ **第二批（P2 快速清理）**：C01、C02、C03、C04、C05、C06、C08
3. ✅ **第三批**：S02 → S01（S01 需要 DB migration）、S03
4. ✅ **決策後**：D01、D02、D03（另 C07、C10、C11）已實作，D01 與 D03 的數值待試玩後調整
5. ✅ **iOS 實機可用**：B06（啟動當機）、B07（登入後掉 session）、B08（登入後重播歡迎動畫）已修正並由 Way 實測。
6. ✅ **實機試玩後的數值調整（D04，2026-10-14）**：對比放慢並提高下限、粗細擾動放寬為 ×0.25–0.75、角度差衰減放慢為 0.97，皆已由 Way 實機確認（訓練難度 34）。同次試玩確認 B04（3x 清晰）、B05、C02、D02 的實機觀感。
7. **下一步：上架準備（第 7.5 節）**，依序 R01 → R02 → R03 → R05 → R04 → R06，R07、R08 由 Way 決定或手動處理；全部完成後跑「上架前實測」。
   - 等訓練難度到 45 以上（6×8 網格）時，順便在實機確認 B04 的重繪是否卡頓、B05 的小格子條紋是否太細。
   - 持續觀察每局正確率是否落在 70–85%（D01）；偏離時再考慮調整 staircase 步幅。
8. **待實機／登入後驗證**：B04、B05（6×8 網格）、D01 正確率、D03 畫面觀感對 staircase 的影響。

## 9. 給 Claude Code 的執行規則

- 一次只做一個 ID，完成後說明改了哪些檔案、如何驗證，然後停下等確認。
- Commit 格式：`fix(B01): use local date for daily achievement keys`
- **不要執行** `npm install`、`npm run build`、`npm run test`、`git push`（見 CLAUDE.md）。
- 遵守第 5.5 節的技術限制；第 5 節的公式除非該 ID 明確要求，否則不改。
- 標示「需決策」或「請 Way 手動處理」的項目不要自行實作。
- UI 改動要檢查：手機 / 桌機、深色模式、導覽列。

## 10. 不在本階段範圍

- 新的訓練任務類型
- Android 版（Apple 登入已移入第 7.5 節 R04）
- 付費機制

## 11. 未來展望

- 局內自適應難度上線後，加入「能力曲線」分析（對比閾值、角度閾值隨時間變化）
- 更多徽章與里程碑
- E2E 測試：主流程已涵蓋（F12）；之後可補登入後的雲端同步、答對路徑的計分與難度變化
