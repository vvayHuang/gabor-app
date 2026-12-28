<script setup lang="ts">
import { useGamePersistence } from '~/composables/useGamePersistence';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { diffDateKeys, localDateKey } from '~/utils/date';

const persistence = useGamePersistence();

// The page can stay open past midnight (the app sits in the background), so check the date again
// on return. Everything below that depends on today follows this value.
const today = ref(localDateKey());
const refreshToday = () => { today.value = localDateKey(); };

// The saved streak only changes when a game ends. Until then a missed day has to be noticed here:
// the streak is still alive if the last game was today or yesterday.
const activeStreak = computed(() => {
    const { currentStreak, lastPlayedDate } = persistence.stats.value;
    return lastPlayedDate && diffDateKeys(lastPlayedDate, today.value) <= 1 ? currentStreak : 0;
});

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

// 過去 7 天（含今天）每天的平均準確度；沒訓練的日子為 null。
// 日期用本地時區的 key，和每日徽章一致（見 utils/date.ts）。
// recentSessions 最多 50 局，一週超過 50 局時最早幾天會算不到。
const accuracyTrend = computed(() => {
    const [year, month, day] = today.value.split('-').map(Number);
    const days = Array.from({ length: 7 }, (_, i) => {
        const date = new Date(year!, month! - 1, day! - (6 - i));
        return { key: localDateKey(date), label: i === 6 ? '今天' : WEEKDAY_LABELS[date.getDay()]!, isToday: i === 6 };
    });

    const byDay = new Map<string, number[]>();
    for (const session of persistence.stats.value.recentSessions) {
        if (!session.created_at || typeof session.accuracy !== 'number') continue;
        const key = localDateKey(new Date(session.created_at));
        const list = byDay.get(key) ?? [];
        list.push(session.accuracy);
        byDay.set(key, list);
    }

    const data = days.map(d => {
        const list = byDay.get(d.key);
        if (!list || list.length === 0) return null;
        return Math.round(list.reduce((sum, v) => sum + v, 0) / list.length);
    });
    const spoken = days.flatMap((d, i) => data[i] === null ? [] : [`${d.isToday ? d.label : `星期${d.label}`} ${data[i]}%`]);

    return {
        labels: days.map(d => d.label),
        data,
        summary: `過去 7 天的平均準確度：${spoken.join('、')}。${spoken.length < days.length ? '其他日子沒有訓練。' : ''}`,
    };
});

onMounted(async () => {
    document.addEventListener('visibilitychange', refreshToday);
    await persistence.loadStats();
});

onUnmounted(() => {
    document.removeEventListener('visibilitychange', refreshToday);
});
</script>

<template>
    <div class="flex-1 flex flex-col px-4 pb-32 text-on-background overflow-y-auto">
        <div class="max-w-screen-xl mx-auto w-full">
            <ToolbarTop headline="紀錄" type="title" />

            <div class="grid grid-cols-1 lg:grid-cols-2 lg:gap-12 gap-y-10">
                <!-- Left Column: Streak & Calendar -->
                <div class="space-y-10">
                    <!-- 1. Current Streak (Large Text) -->
                    <div class="space-y-2">
                        <div class="flex items-end space-x-4">
                            <h3 class="display-lg-emphasis text-primary">{{ activeStreak }}</h3>
                            <span class="title-lg-emphasis text-primary">連續達成天數</span>
                        </div>
                    </div>

                    <!-- 2. Activity Calendar -->
                    <div class="space-y-4">
                        <Calendar :key="today" :achievements="persistence.stats.value.achievements" />
                    </div>
                </div>

                <!-- Right Column: Training Stats -->
                <div class="space-y-10">
                    <!-- 3. Training Stats Overview -->
                    <div class="space-y-6">
                        <h3 class="title-md-emphasis text-on-surface-variant">訓練統計</h3>

                        <div class="grid grid-cols-2 gap-y-6 gap-x-8">
                            <!-- Total Sessions -->
                            <div class="flex flex-col">
                                <span class="label-sm text-on-surface-variant font-bold uppercase tracking-widest mb-1">總訓練次數</span>
                                <span class="title-lg-emphasis text-on-surface">{{ persistence.stats.value.totalSessions }} <span
                                        class="label-sm">次</span></span>
                            </div>
                            <!-- High Score -->
                            <div class="flex flex-col border-l border-outline-variant/30 pl-6">
                                <span class="label-sm text-on-surface-variant font-bold uppercase tracking-widest mb-1">歷史最高分</span>
                                <span class="title-lg-emphasis text-on-surface">{{ persistence.stats.value.highScore }} <span
                                        class="label-sm">分</span></span>
                            </div>
                            <!-- Total Training Time -->
                            <div class="flex flex-col">
                                <span class="label-sm text-on-surface-variant font-bold uppercase tracking-widest mb-1">累計時長</span>
                                <span class="title-lg-emphasis text-on-surface">{{
                                    Math.round(persistence.stats.value.totalTimeMinutes || 0) }} <span
                                        class="label-sm">分鐘</span></span>
                            </div>
                            <!-- Longest Streak -->
                            <div class="flex flex-col border-l border-outline-variant/30 pl-6">
                                <span class="label-sm text-on-surface-variant font-bold uppercase tracking-widest mb-1">最長連續</span>
                                <span class="title-lg-emphasis text-on-surface">{{ persistence.longestStreak.value }} <span
                                        class="label-sm">天</span></span>
                            </div>

                            <!-- Integrated Progress Bar -->
                            <div class="col-span-2 flex flex-col pt-2">
                                <span
                                    class="label-sm text-on-surface-variant font-bold uppercase tracking-widest mb-2.5">升級進度</span>
                                <div class="flex items-center space-x-4">
                                    <div class="flex-1 h-2 bg-surface-variant rounded-full overflow-hidden">
                                        <div class="h-full bg-primary transition-all duration-1000 ease-out rounded-full"
                                            :style="{ width: persistence.levelProgress.value + '%' }"></div>
                                    </div>
                                    <span class="label-md text-on-surface font-bold">{{ Math.round(persistence.levelProgress.value)
                                        }}%</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- 4. Accuracy Trend -->
                    <TrendChart :data="accuracyTrend.data" :labels="accuracyTrend.labels" :summary="accuracyTrend.summary" />
                </div>
            </div>
        </div>
    </div>
</template>
