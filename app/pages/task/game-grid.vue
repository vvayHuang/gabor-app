<template>
    <div ref="pageContainer" class="flex-1 flex flex-col px-4 space-y-8 relative transition-colors duration-100">
        <!-- Header & Title (Hidden during phase transition) -->
        <template v-if="!showPhaseTransition">
            <TaskHeader class="z-20 w-full max-w-2xl lg:max-w-4xl mx-auto pt-4" :current="currentLevelInPhase - 1" :total="levelsPerPhase"
                @exit="handleExit" />

            <!-- Instruction Title -->
            <!-- 答錯時改成「答錯了」：正確格子的光圈與答對時相同，沒有文字會被誤認成答對 -->
            <div class="flex items-center space-x-2 mb-8 w-full max-w-2xl lg:max-w-4xl mx-auto">
                <div v-if="feedbackState === 'ERROR'"
                    class="flex-shrink-0 w-10 h-10 rounded-full bg-error-container flex items-center justify-center">
                    <Icon name="material-symbols:close" size="24" class="text-on-error-container" />
                </div>
                <div v-else class="flex-shrink-0 w-10 h-10 rounded-full bg-primary-fixed flex items-center justify-center">
                    <Icon name="material-symbols:question-mark" size="24" class="text-on-primary-fixed" />
                </div>
                <h1 class="headline-sm-emphasis text-on-surface text-balance" aria-live="polite">
                    {{ feedbackState === 'ERROR' ? '答錯了，正解已標出' : '請選出角度不同的符號' }}
                </h1>
            </div>
        </template>

        <!-- Exit Confirmation Dialog -->
        <Teleport v-if="showExitConfirmation" to="body">
            <div
                class="antialiased fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm mb-0">
                <div ref="exitDialog" role="alertdialog" aria-modal="true" aria-labelledby="exit-dialog-title"
                    aria-describedby="exit-dialog-text" tabindex="-1"
                    class="outline-none bg-surface-container-high p-6 rounded-2xl shadow-xl max-w-sm w-full mx-4 border border-outline-variant">
                    <h3 id="exit-dialog-title" class="text-xl font-bold text-on-surface mb-2">確定要離開嗎？</h3>
                    <p id="exit-dialog-text" class="text-on-surface-variant mb-6">
                        {{ stageOneResult ? '第一階段會計入紀錄，第二階段不會。' : '您的進度將會遺失。' }}
                    </p>
                    <div class="flex justify-end space-x-3">
                        <button
                            class="px-4 py-2 text-on-surface-variant hover:text-on-surface hover:bg-on-surface/10 rounded-full transition"
                            @click="cancelExit">
                            取消
                        </button>
                        <button
                            class="px-4 py-2 bg-error text-on-error hover:bg-error-container hover:text-on-error-container rounded-full transition font-medium"
                            :disabled="isExiting" @click="confirmExit">
                            離開
                        </button>
                    </div>
                </div>
            </div>
        </Teleport>

        <!-- Game Grid Container -->
        <div v-if="gameStarted && !showPhaseTransition"
            class="relative w-full max-w-2xl lg:max-w-4xl mx-auto flex items-center justify-center min-h-[min(496px,calc(100dvh-242px))] lg:min-h-[620px]">
            <!-- Actual Game Grid -->
            <div class="grid w-full items-center justify-items-center" role="group" aria-label="符號網格"
                @keydown="handleGridKeydown" @pointerdown="handleGridPointerDown" :style="{
                gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${gridRows}, minmax(0, 1fr))`,
                gap: `${gridGap}px`,
                maxWidth: gridMaxWidth ? `${gridMaxWidth}px` : undefined,
                opacity: isGridReady ? 1 : 0
            }">
                <!-- 用 roving tabindex：整個網格只佔一個 Tab 停駐點，格子之間用方向鍵移動 -->
                <button v-for="(item, index) in gridItems" :key="`cell-${index}`" type="button"
                    :ref="(el) => { if (el) gridItemRefs[index] = el }"
                    :aria-label="getCellLabel(index)" :tabindex="index === focusedIndex ? 0 : -1"
                    class="relative group aspect-square flex items-center justify-center cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    @click="handleInteraction(index)" @focus="focusedIndex = index"
                    :class="{ 'pointer-events-none': feedbackState !== 'IDLE' || !isInputEnabled }">
                    <span class="absolute rounded-full ring-2 pointer-events-none z-20 transition-all duration-100"
                        :style="{ width: `${canvasSize}px`, height: `${canvasSize}px` }"
                        :class="getHaloClass(index)">
                    </span>
                    <ClientOnly>
                        <GaborCanvas :ref="el => { if (el) canvasRefs[index] = el }" :size="canvasSize" :params="displayItems[index]"
                            :secondary-color="secondaryColor"
                            :profile-gamma="profileGamma" />
                    </ClientOnly>
                </button>
            </div>
        </div>

        <!-- Phase Transition UI -->
        <div v-if="showPhaseTransition" class="fixed inset-0 z-30 flex flex-col items-center justify-center p-4">
            <div ref="transitionText" class="text-center space-y-2 opacity-0">
                <h2 class="display-md text-on-surface">第一階段完成</h2>
                <p class="body-lg-emphasis text-on-surface text-balance">眨眨眼、放鬆一下，再繼續下一階段。</p>
            </div>

            <!-- Bottom Action Area -->
            <div ref="transitionButton" class="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md px-4 pb-[calc(16px+env(safe-area-inset-bottom))] opacity-0">
                <Buttons buttonStyle="Bordered - Prominent" size="Large" @click="startNextPhase" label="開始" />
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router';
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { gsap } from 'gsap';
import { Capacitor } from '@capacitor/core';
import { Haptics, NotificationType } from '@capacitor/haptics';
import { useGameState } from '~/composables/useGameState';
import { useGamePersistence } from '~/composables/useGamePersistence';
import { useAppSettings } from '~/composables/useAppSettings';
import { useGaborAppearance } from '~/composables/useGaborAppearance';
import { useAudio } from '~/composables/useAudio';
import { useModalDialog } from '~/composables/useModalDialog';
import type { GaborParams } from '~/types/gabor';

const router = useRouter();
const route = useRoute();

// --- Composables ---
const gameState = useGameState();
const persistence = useGamePersistence();
const settings = useAppSettings();
const { playSound } = useAudio();

// --- Local State ---
type GamePhase = 'STAGE_1' | 'STAGE_2' | 'GAME_OVER';
type FeedbackState = 'IDLE' | 'SUCCESS' | 'ERROR';

const gamePhase = ref<GamePhase>('STAGE_1');
const currentLevelInPhase = ref(1);
const levelsPerPhase = 5; 
const gridCols = ref(3);
const gridRows = ref(4);
const gridGap = ref(16);
// 手機版網格的最大寬度（px）。格子是 1fr + aspect-square，列高跟著欄寬走，
// 所以要把網格收窄到剛好等於斑塊尺寸，高度上限才算得準。桌機版為 null（不限制）。
const gridMaxWidth = ref<number | null>(null);
const DESKTOP_GRID_GAP = 16;
const MOBILE_GRID_GAPS = [16, 8];
// 手機版網格以外的垂直空間：狀態列 + 頁首 + 題目列（226px）與底部留白（16px）。
// 與模板中網格容器的 min-h calc(100dvh-242px) 必須一致。
const MOBILE_CHROME_HEIGHT = 242;
// 手機版內容區：layout 的 max-w-[440px] 扣掉本頁 px-4 左右各 16px
const MOBILE_MAX_CONTENT_WIDTH = 440;
const MOBILE_PAGE_PADDING = 32;

// 桌機版各欄數的理想格子尺寸；斑塊的條紋與外形是以這個尺寸為基準設計的。
const getDesktopIdealSize = (cols: number) => cols > 5 ? 110 : (cols > 4 ? 130 : (cols > 3 ? 150 : 185));

// 響應式計算斑塊尺寸，大螢幕 (lg breakpoint >= 1024px) 下顯著放大，確保桌面端條紋特徵大而清晰
const getResponsiveLayout = (cols: number, rows: number) => {
    const mobileIdeal = cols > 4 ? 70 : (cols > 3 ? 90 : 120);
    if (typeof window === 'undefined') return { size: mobileIdeal, gap: DESKTOP_GRID_GAP, maxWidth: null };
    const isDesktop = window.innerWidth >= 1024;
    if (isDesktop) {
        const gap = DESKTOP_GRID_GAP;
        const idealSize = getDesktopIdealSize(cols);
        const maxGridWidth = Math.min(window.innerWidth * 0.78, 896);
        const widthBound = (maxGridWidth - ((cols - 1) * gap)) / cols;
        const heightBound = (window.innerHeight - 300 - ((rows - 1) * gap)) / rows;
        return { size: Math.max(96, Math.floor(Math.min(idealSize, widthBound, heightBound))), gap, maxWidth: null };
    }
    // 行動端：理想尺寸當上限，再受可用寬度與高度限制。
    // 16px 間距放不下理想尺寸時才縮成 8px。
    const availableWidth = Math.min(window.innerWidth, MOBILE_MAX_CONTENT_WIDTH) - MOBILE_PAGE_PADDING;
    const availableHeight = window.innerHeight - MOBILE_CHROME_HEIGHT;
    let size = 0;
    let gap = DESKTOP_GRID_GAP;
    for (const candidate of MOBILE_GRID_GAPS) {
        const widthBound = (availableWidth - ((cols - 1) * candidate)) / cols;
        const heightBound = (availableHeight - ((rows - 1) * candidate)) / rows;
        size = Math.max(1, Math.floor(Math.min(mobileIdeal, widthBound, heightBound)));
        gap = candidate;
        if (size >= mobileIdeal) break;
    }
    return { size, gap, maxWidth: cols * size + (cols - 1) * gap };
};

const canvasSize = ref(80);

const updateResponsiveSize = () => {
    const layout = getResponsiveLayout(gridCols.value, gridRows.value);
    canvasSize.value = layout.size;
    gridGap.value = layout.gap;
    gridMaxWidth.value = layout.maxWidth;
};
const gameStarted = ref(false);
const showPhaseTransition = ref(false);

const feedbackState = ref<FeedbackState>('IDLE');
const selectedIndex = ref(-1);
// 答錯後換題前，短暫標示正確的那一格
const isRevealingTarget = ref(false);
const REVEAL_DURATION_MS = 1600;
// 答對後，目標格放大並亮著光暈的停留時間，之後才縮小消失並換題
const CORRECT_HOLD_MS = 800;
const canvasRefs = ref<any[]>([]);
const gridItemRefs = ref<any[]>([]);
const pageContainer = ref<HTMLElement | null>(null);
const transitionText = ref<HTMLElement | null>(null);
const transitionButton = ref<HTMLElement | null>(null);
const isGridReady = ref(false);
const clickStartTime = ref(0);
// 進場動畫播完才開放作答並開始計時，反應時間不含進場動畫。
const isInputEnabled = ref(false);
// 每產生一題就遞增，讓上一題殘留的動畫回呼無法開放新一題的作答。
let levelToken = 0;
// 頁面是否仍掛載中。GSAP 不會因元件卸載而自動停止 tween，計時器同理，
// 因此離開頁面後的殘留回呼必須靠這個旗標擋下，避免把玩家從別的頁面彈走。
let isPageActive = true;

// --- Colors ---
// 墨色與輪廓 gamma 與教學頁共用，定義在 useGaborAppearance。
const { inkColor: secondaryColor, profileGamma } = useGaborAppearance();

// --- Level Data ---
const gridItems = ref<GaborParams[]>([]);
// 格子比桌機理想尺寸小時（手機、矮視窗），把斑塊等比縮小：sigma 變小、頻率變高，
// 條紋數量與外形和桌機一致。否則固定 px 的斑塊會塞滿小格子並被邊緣淡出切成圓盤。
const stimulusScale = computed(() => Math.min(1, canvasSize.value / getDesktopIdealSize(gridCols.value)));
const displayItems = computed<GaborParams[]>(() => {
    const scale = stimulusScale.value;
    if (scale === 1) return gridItems.value;
    return gridItems.value.map(item => ({
        ...item,
        frequency: item.frequency / scale,
        sigma: item.sigma * scale
    }));
});
const targetIndex = ref(0);

// --- Session Result ---
// 要寫進紀錄的一局成績（整局，或中途離開時已完成的第一階段）
interface SessionResult {
    score: number;
    accuracy: number;
    correctCount: number;
    incorrectCount: number;
    avgResponseTime: number;
    difficultyLevel: number;
    elapsedMs: number;
}

// Time away from the app (in the background or on another tab) is not training time: move the
// start of the game and of the current question forward by it, as if the clock had stopped.
let awaySince: number | null = null;
const excludeTimeAway = () => {
    const now = Date.now();
    if (awaySince !== null) {
        const away = now - awaySince;
        gameState.state.session.startTime += away;
        // A question that opened while away starts now, not in the future
        clickStartTime.value = Math.min(now, clickStartTime.value + away);
    }
    awaySince = document.hidden ? now : null;
};

const takeResultSnapshot = (): SessionResult => {
    excludeTimeAway(); // the game can also end on a hidden tab
    const session = gameState.state.session;
    return {
        score: session.score,
        accuracy: gameState.accuracy.value,
        correctCount: session.correctCount,
        incorrectCount: session.incorrectCount,
        avgResponseTime: gameState.averageResponseTime.value,
        difficultyLevel: session.difficultyLevel,
        elapsedMs: Date.now() - session.startTime
    };
};

// 第一階段最後一題作答完時的成績。第二階段中途離開時改存這一份，
// 已完成的階段才不會跟著遺失。
const stageOneResult = ref<SessionResult | null>(null);
// 本局成績是否已寫入：整局結算與中途離開只能擇一，避免同一局存兩次
let isResultSaved = false;

// --- Core Logic ---

// 只負責進場動畫；斑塊繪製由 GaborCanvas 自己的 watcher 處理，避免同一關重複繪製。
const playGridEntrance = () => {
    const token = levelToken;
    // onComplete 與 onInterrupt 都要開放作答：動畫被中斷時 onComplete 不會觸發，
    // 只掛 onComplete 會讓整個網格永遠不能點。
    const enableInput = () => {
        if (!isPageActive || token !== levelToken || isInputEnabled.value) return;
        clickStartTime.value = Date.now();
        isInputEnabled.value = true;
        // 鍵盤操作中換題或換階段時，把焦點放回網格，不用每題重新按 Tab
        if (isKeyboardNavigating) gridItemRefs.value[focusedIndex.value]?.focus();
    };

    const validRefs = gridItemRefs.value.filter(el => el);
    if (validRefs.length > 0) {
        gsap.set(validRefs, { scale: 0.4, opacity: 0 });
        isGridReady.value = true;
        gsap.to(validRefs, {
            scale: 1,
            opacity: 1,
            duration: 0.5,
            stagger: 0.04,
            ease: 'back.out(1.5)',
            overwrite: true,
            onComplete: enableInput,
            onInterrupt: enableInput
        });
    } else {
        // 沒有可動畫的格子時不能等一個永遠不會回呼的 tween
        enableInput();
    }
}

const startNewGame = async () => {
    gameState.startSession();
    await persistence.loadStats();
    
    // 起始難度沿用上一局結束時的能力難度（與 XP 等級分開），局內再由 staircase 調整
    gameState.setDifficultyLevel(persistence.difficultyLevel.value);

    // 從難度引擎獲取初始參數；網格大小在一個階段內固定
    const params = gameState.getDifficultyParams(gameState.state.session.difficultyLevel);
    gridCols.value = params.grid.cols;
    gridRows.value = params.grid.rows;
    updateResponsiveSize();

    gamePhase.value = 'STAGE_1';
    currentLevelInPhase.value = 1;
    gameStarted.value = true;
    showPhaseTransition.value = false;

    canvasRefs.value = [];
    gridItemRefs.value = [];

    generateLevel();
};

const startNextPhase = () => {
    showPhaseTransition.value = false;
    isGridReady.value = false; 

    // 第二階段沿用同一條 staircase，只依當下難度重新決定網格大小
    const params = gameState.getDifficultyParams(gameState.state.session.difficultyLevel);
    
    gridCols.value = params.grid.cols;
    gridRows.value = params.grid.rows;
    updateResponsiveSize();
    
    gamePhase.value = 'STAGE_2';
    currentLevelInPhase.value = 1;
    gameStarted.value = true;

    gridItems.value = [];
    canvasRefs.value = [];
    gridItemRefs.value = [];

    nextTick(() => generateLevel());
};

const generateLevel = () => {
    feedbackState.value = 'IDLE';
    selectedIndex.value = -1;
    isRevealingTarget.value = false;
    isGridReady.value = false;
    isInputEnabled.value = false;
    levelToken++;

    nextTick(() => {
        const count = gridCols.value * gridRows.value;
        targetIndex.value = Math.floor(Math.random() * count);
        if (focusedIndex.value >= count) focusedIndex.value = 0;

        // --- 呼叫難度引擎 ---
        const diff = gameState.getDifficultyParams(gameState.state.session.difficultyLevel);

        const baseAngle = Math.random() * 360;
        const targetAngle = (baseAngle + diff.angleOffset) % 360;
        const baseSF = diff.cyclesPerMm / settings.pxPerMm.value;

        gridItems.value = Array.from({ length: count }, (_, i): GaborParams => {
            const isTarget = i === targetIndex.value;

            // 樣式可各自變化，但答題判斷仍只看目標項的角度差。
            // 對比的擾動幅度刻意壓小（D03），避免單題難易被運氣左右、干擾 staircase。
            // 頻率範圍在 D04 放寬（D03 為 0.40–0.55，實機上格子粗細太像）。
            const orientation = isTarget ? targetAngle : baseAngle;
            const frequency = baseSF * (0.25 + Math.random() * 0.5);
            const sigma = (3.7 + Math.random() * 1.5) * settings.pxPerMm.value;
            const phase = Math.random() * Math.PI * 2;
            const contrast = Math.min(1, diff.contrast * (1.0 + Math.random() * 0.10));

            return {
                orientation,
                frequency,
                contrast,
                sigma,
                phase,
            };
        });

        nextTick(() => playGridEntrance());
    });
};

// 答錯的觸覺回饋。iOS WebView 不支援 navigator.vibrate，原生平台改走 Haptics；
// Web 維持原本的 navigator.vibrate，不支援的瀏覽器就靜默略過。
const triggerErrorHaptic = () => {
    if (Capacitor.isNativePlatform()) {
        Haptics.notification({ type: NotificationType.Error }).catch(() => {});
    } else if (navigator.vibrate) {
        navigator.vibrate(100);
    }
};

// 光圈：主色標出正確的格子（答對時是選中的那格，答錯時是揭曉的目標格），
// 答錯時點錯的格子另外用錯誤色標出，兩者才不會看起來一樣。
const getHaloClass = (index: number) => {
    if (feedbackState.value === 'ERROR' && selectedIndex.value === index) {
        return 'bg-error/20 ring-error/70 opacity-100 scale-105';
    }
    const isCorrectCell = (feedbackState.value === 'SUCCESS' && selectedIndex.value === index)
        || (isRevealingTarget.value && targetIndex.value === index);
    return isCorrectCell ? 'bg-primary/20 ring-primary/70 opacity-100 scale-105' : 'bg-primary/20 ring-primary/70 opacity-0 scale-95';
};

// --- Keyboard / Accessibility ---
// 目前擁有 tabindex=0 的格子；方向鍵移動它，Enter / 空白鍵由 <button> 原生觸發 click。
const focusedIndex = ref(0);
// 玩家是否正在用鍵盤操作網格（用滑鼠或觸控點擊後即視為否）
let isKeyboardNavigating = false;

// 標籤只描述位置，不透露哪一格是目標
const getCellLabel = (index: number) => {
    const row = Math.floor(index / gridCols.value) + 1;
    const col = (index % gridCols.value) + 1;
    return `第 ${row} 列，第 ${col} 欄`;
};

const handleGridPointerDown = () => {
    isKeyboardNavigating = false;
};

const handleGridKeydown = (event: KeyboardEvent) => {
    const cols = gridCols.value;
    const count = gridItems.value.length;
    const current = focusedIndex.value;
    let next = current;

    switch (event.key) {
        case 'ArrowRight':
            if (current % cols < cols - 1 && current + 1 < count) next = current + 1;
            break;
        case 'ArrowLeft':
            if (current % cols > 0) next = current - 1;
            break;
        case 'ArrowDown':
            if (current + cols < count) next = current + cols;
            break;
        case 'ArrowUp':
            if (current - cols >= 0) next = current - cols;
            break;
        case 'Enter':
        case ' ':
            // 按住不放的連發不算作答，避免下一題一開放就被自動選掉
            if (event.repeat) event.preventDefault();
            isKeyboardNavigating = true;
            return;
        default:
            return;
    }

    // 方向鍵預設會捲動頁面
    event.preventDefault();
    isKeyboardNavigating = true;
    if (next !== current) {
        focusedIndex.value = next;
        gridItemRefs.value[next]?.focus();
    }
};

// 一個階段的最後一題答完後的收尾：進入階段轉場或結算整局。
const finishPhase = () => {
    // 卸載後才觸發的回呼（例如玩家在收尾動畫播放中按了離開）不得繼續推進流程，
    // 避免對已銷毀的頁面寫入狀態。
    if (!isPageActive || gamePhase.value === 'GAME_OVER') return;

    if (gamePhase.value === 'STAGE_1') {
        showPhaseTransition.value = true;
        isGridReady.value = false;
        nextTick(() => {
            const tl = gsap.timeline();
            tl.to(transitionText.value, { opacity: 1, y: -20, duration: 0.8, ease: 'power2.out' })
              .to(transitionButton.value, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, "-=0.2");
        });
    } else {
        handleGameOver();
    }
};

// 一題作答完（不論對錯）後的推進：還有題目就出下一題，否則播放收尾動畫並結束階段。
const advanceLevel = () => {
    if (!isPageActive || gamePhase.value === 'GAME_OVER') return;

    if (currentLevelInPhase.value > levelsPerPhase) {
        const validRefs = gridItemRefs.value.filter(el => el);
        if (validRefs.length > 0) {
            // 動畫被中斷時 onComplete 不會觸發，
            // 若只掛 onComplete，階段結束就會停在空白畫面。
            gsap.to(validRefs, {
                opacity: 0,
                scale: 0.6,
                duration: 0.8,
                stagger: { each: 0.06, from: "center" },
                ease: 'power2.inOut',
                onComplete: finishPhase,
                onInterrupt: finishPhase
            });
        } else {
            // 沒有可動畫的格子時直接結算，不能等一個永遠不會回呼的 tween
            finishPhase();
        }
        return;
    }
    generateLevel();
};

// 答錯後的揭曉：目標格亮出光暈、其餘格子淡出（點錯的那格保留錯誤色標記），停留一下再推進。
const revealTargetThenAdvance = () => {
    if (!isPageActive || gamePhase.value === 'GAME_OVER') return;

    isRevealingTarget.value = true;
    const others = gridItemRefs.value.filter((el, i) => el && i !== targetIndex.value && i !== selectedIndex.value);
    if (others.length > 0) {
        gsap.to(others, { opacity: 0.3, duration: 0.5, ease: 'power2.out' });
    }

    advanceTimer = setTimeout(() => {
        advanceTimer = null;
        advanceLevel();
    }, REVEAL_DURATION_MS);
};

const handleInteraction = (index: number) => {
    if (!isInputEnabled.value || feedbackState.value !== 'IDLE') return;

    selectedIndex.value = index;
    const responseTime = Date.now() - clickStartTime.value;
    const isCorrect = index === targetIndex.value;

    gameState.recordResponse(isCorrect, responseTime);

    if (gamePhase.value === 'STAGE_1' && currentLevelInPhase.value === levelsPerPhase) {
        stageOneResult.value = takeResultSnapshot();
    }

    if (isCorrect) {
        playSound('success');
        const targetEl = gridItemRefs.value[index];
        const targetCanvas = canvasRefs.value[index];
        feedbackState.value = 'SUCCESS';

        if (targetCanvas?.triggerInvert) {
            targetCanvas.triggerInvert();
        }

        if (targetEl) {
            gsap.timeline()
                .to(targetEl, { scale: 1.08, duration: 0.12, ease: 'power2.out' })
                .to(targetEl, { scale: 0, opacity: 0, duration: 0.28, ease: 'power2.in' }, `+=${CORRECT_HOLD_MS / 1000}`);
        }

        currentLevelInPhase.value++;

        advanceTimer = setTimeout(() => {
            advanceTimer = null;
            advanceLevel();
        }, 300 + CORRECT_HOLD_MS);

    } else {
        // 答錯不能重選：記為錯誤，揭曉正確的格子後換下一題。feedbackState 維持 ERROR
        // 鎖住網格，由 generateLevel() 重設回 IDLE。
        playSound('error');
        feedbackState.value = 'ERROR';
        triggerErrorHaptic();

        currentLevelInPhase.value++;

        const targetEl = gridItemRefs.value[index];
        if (targetEl) {
            // onComplete 與 onInterrupt 都要推進：若這個 tween 在播完前被其他
            // 帶 overwrite 的動畫殺掉，只靠 onComplete 會永遠卡在 ERROR。
            let hasAdvanced = false;
            const advanceAfterShake = () => {
                if (hasAdvanced) return;
                hasAdvanced = true;
                gsap.set(targetEl, { x: 0 });
                revealTargetThenAdvance();
            };
            gsap.fromTo(targetEl, { x: 0 }, {
                x: 6, duration: 0.07, repeat: 5, yoyo: true, ease: 'power2.inOut',
                onComplete: advanceAfterShake,
                onInterrupt: advanceAfterShake
            });
        } else {
            // 取不到 DOM ref 時沒有動畫可等，必須立刻推進，
            // 否則 feedbackState 會卡在 ERROR，所有格子的 pointer-events-none
            // 不會解除，玩家只能退出遊戲。
            revealTargetThenAdvance();
        }
    }
};

// Saved on the device before this returns; the cloud sync continues in the background,
// so a stalled connection cannot leave the player on a blank page.
const saveResult = (result: SessionResult) => {
    isResultSaved = true;

    persistence.recordSession({
        score: result.score,
        accuracy: result.accuracy,
        correct_count: result.correctCount,
        incorrect_count: result.incorrectCount,
        avg_response_time: result.avgResponseTime,
        total_time_ms: result.elapsedMs
    });

    // 以下四個為純本地狀態異動，最後統一呼叫一次 saveStats() 持久化，
    // 避免每個函式各自觸發 getUser() / upsert（原本結算一次最多產生近 10 次網路請求）。
    persistence.updateHighScore(result.score);
    persistence.updateConsecutiveDays();
    persistence.addTrainingTime(result.elapsedMs);
    persistence.setDifficultyLevel(result.difficultyLevel);
    // 每 700 分一級，2800 分以上才是 5 級；級距太窄時幾乎每局都滿級
    persistence.recordAchievement(Math.floor(result.score / 700) + 1);
    void persistence.saveStats();
};

const handleGameOver = () => {
    if (!pageContainer.value) return;
    gsap.to(pageContainer.value, {
        opacity: 0, duration: 0.6, ease: 'power2.inOut',
        onComplete: () => {
            // 淡出期間玩家已確認離開，第一階段的成績已經存了
            if (isResultSaved) return;
            gamePhase.value = 'GAME_OVER';
            const result = takeResultSnapshot();

            gameState.endSession();

            saveResult(result);

            router.push('/daily-goal');
        }
    });
};

const showExitConfirmation = ref(false);
const isExiting = ref(false);
const handleExit = () => showExitConfirmation.value = true;
const cancelExit = () => showExitConfirmation.value = false;
const exitDialog = ref<HTMLElement | null>(null);
useModalDialog(exitDialog, showExitConfirmation, cancelExit);
const confirmExit = () => {
    // 整局結算已經開始，會自己存檔並前往結果頁
    if (isExiting.value || gamePhase.value === 'GAME_OVER') return;
    isExiting.value = true;
    // 第二階段中途離開：已完成的第一階段照常計入紀錄
    if (stageOneResult.value && !isResultSaved) {
        saveResult(stageOneResult.value);
    }
    router.push('/prepare');
};

let resizeHandler: (() => void) | null = null;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;
// 答對後、或答錯揭曉後推進下一關（或收尾）的計時器，卸載時必須清掉
let advanceTimer: ReturnType<typeof setTimeout> | null = null;

onMounted(async () => {
    gridItemRefs.value = []
    settings.loadSettings();

    // resize 監聽器：debounce 後只更新 canvasSize，
    // 尺寸真的改變時由各個 GaborCanvas 自行重繪一次（拖曳視窗不會連續重繪整個網格）。
    resizeHandler = () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(updateResponsiveSize, 120);
    };
    window.addEventListener('resize', resizeHandler);

    document.addEventListener('visibilitychange', excludeTimeAway);
    excludeTimeAway(); // the page may have been opened on a hidden tab

    await startNewGame();
});

onUnmounted(() => {
    // 順序很重要：先關掉旗標，再殺 tween。killTweensOf 會觸發 onInterrupt，
    // 旗標若還開著，收尾動畫的 onInterrupt 就會在頁面已卸載後繼續推進流程。
    isPageActive = false;

    if (advanceTimer) {
        clearTimeout(advanceTimer);
        advanceTimer = null;
    }
    if (resizeTimer) {
        clearTimeout(resizeTimer);
        resizeTimer = null;
    }
    if (resizeHandler) {
        window.removeEventListener('resize', resizeHandler);
        resizeHandler = null;
    }
    document.removeEventListener('visibilitychange', excludeTimeAway);

    // GSAP 不會因為元件卸載就停止動畫，殘留的 tween 會繼續在脫離 DOM 的節點上執行。
    const animatedTargets = [
        ...gridItemRefs.value.filter(el => el),
        pageContainer.value,
        transitionText.value,
        transitionButton.value
    ].filter(Boolean);
    if (animatedTargets.length > 0) {
        gsap.killTweensOf(animatedTargets);
    }
});
</script>
