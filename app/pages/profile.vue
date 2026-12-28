<template>
    <div class="flex-1 flex flex-col px-4 pb-32 text-on-background overflow-y-auto">
        <div class="max-w-screen-xl mx-auto w-full">
            <ToolbarTop headline="個人資料" type="header">
                <template #right>
                    <NuxtLink to="/settings" aria-label="設定" class="p-2 lg:hidden">
                        <Icon name="material-symbols:settings-outline" size="24" class="text-on-background" />
                    </NuxtLink>
                </template>
            </ToolbarTop>

            <div class="grid grid-cols-1 lg:grid-cols-2 lg:gap-12 gap-y-10">
                <!-- Left Column: User Info & Overview -->
                <div class="space-y-10">
                    <!-- User Info Section -->
                    <div class="flex flex-row items-center gap-6">
                        <!-- Simple Avatar -->
                        <div class="relative">
                            <div
                                class="w-[88px] h-[88px] bg-surface-variant rounded-full overflow-hidden flex-shrink-0 border-2 border-on-surface/[0.05] p-1">
                                <img :src="avatarUrl" alt="" class="w-full h-full object-cover rounded-full"
                                    @error="avatarFailed = true">
                            </div>
                        </div>

                        <!-- User Name & Status -->
                        <div class="flex flex-col items-start gap-1">
                            <h2 class="title-lg-emphasis text-on-background">{{ user?.user_metadata?.full_name || '使用者' }}</h2>
                            <span class="label-sm text-on-surface-variant font-medium">
                                <template v-if="joinedDate">{{ joinedDate }} 加入</template>
                                <template v-else>&nbsp;</template>
                            </span>
                        </div>
                    </div>

                    <!-- Unified Overview Section -->
                    <div class="space-y-6">
                        <h3 class="title-md-emphasis text-on-surface-variant">概覽</h3>

                        <div class="grid grid-cols-2 gap-y-6 gap-x-8">
                            <!-- Current Level -->
                            <div class="flex flex-col">
                                <span
                                    class="label-sm text-on-surface-variant font-bold uppercase tracking-widest mb-1">目前等級</span>
                                <span class="title-lg-emphasis text-on-surface">Lv.{{ persistence.currentLevel.value }}</span>
                            </div>
                            <!-- Total XP -->
                            <div class="flex flex-col border-l border-outline-variant/30 pl-6">
                                <span
                                    class="label-sm text-on-surface-variant font-bold uppercase tracking-widest mb-1">累積經驗</span>
                                <span class="title-lg-emphasis text-on-surface">{{ persistence.stats.value.totalXP }} <span
                                        class="label-sm">XP</span></span>
                            </div>
                            <!-- Training Difficulty -->
                            <div class="flex flex-col">
                                <span
                                    class="label-sm text-on-surface-variant font-bold uppercase tracking-widest mb-1">訓練難度</span>
                                <span class="title-lg-emphasis text-on-surface">{{ persistence.difficultyLevel.value }} <span
                                        class="label-sm">/ 100</span></span>
                            </div>
                        </div>

                        <p class="body-sm text-on-surface-variant text-pretty">
                            等級隨累積經驗提升，不會下降。訓練難度則依每次作答的表現升降，決定題目的難易。
                        </p>
                    </div>
                </div>

                <!-- Right Column: Achievements -->
                <div class="space-y-6">
                    <!-- Honor Moments (Achievements) -->
                    <div class="space-y-4 pb-8">
                        <h3 class="title-md-emphasis text-on-surface-variant">成就紀錄</h3>

                        <div class="grid grid-cols-4 lg:grid-cols-3 gap-6">
                            <div v-for="ach in achievements" :key="ach.id"
                                class="group cursor-help" :title="ach.description">
                                <!-- Read as one item: name, state and condition (role="text" is WebKit's, others use img) -->
                                <div class="flex flex-col items-center space-y-2" role="text img"
                                    :aria-label="`${ach.name}，${isUnlocked(ach) ? '已解鎖' : '未解鎖'}，${ach.description}`">
                                    <div class="relative transition-transform duration-300 group-hover:scale-110" aria-hidden="true">
                                        <HonorShape :index="ach.shapeIndex" :class="isUnlocked(ach) ? '' : 'grayscale opacity-30'" />
                                        <div v-if="!isUnlocked(ach)" class="absolute inset-0 flex items-center justify-center">
                                            <Icon name="material-symbols:lock-outline" size="16" class="text-on-surface/50" />
                                        </div>
                                    </div>
                                    <span class="label-sm text-center leading-tight font-medium" aria-hidden="true"
                                        :class="isUnlocked(ach) ? 'text-on-surface' : 'text-on-surface-variant'">
                                        {{ ach.name }}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { onMounted, computed, ref } from 'vue';
import { useGamePersistence } from '~/composables/useGamePersistence';
import defaultAvatar from '~/assets/default-avatar.svg';

const persistence = useGamePersistence();
// JWT claims 上有 email / user_metadata（頭像、暱稱都在這裡），可直接用；
// 但沒有 created_at，註冊日期只能另外從 auth.getUser() 取。
const user = useSupabaseUser();
const supabase = useSupabaseClient();
const manualDate = ref<string | null>(null);

// The account avatar is a remote image; use the bundled one when it cannot load (e.g. offline)
const avatarFailed = ref(false);
const avatarUrl = computed(() => (!avatarFailed.value && user.value?.user_metadata?.avatar_url) || defaultAvatar);

const joinedDate = computed(() => {
    const rawDate = manualDate.value;
    if (!rawDate) return null;

    const date = new Date(rawDate);
    if (isNaN(date.getTime())) return null;

    return `${date.getFullYear()}年${date.getMonth() + 1}月`;
});

// 定義成就邏輯
const achievements = [
    { id: 'first_run', name: '初次體驗', shapeIndex: 1, description: '完成第一次訓練', check: (stats: any) => stats.totalXP > 0 },
    { id: 'streak_3', name: '毅力初現', shapeIndex: 2, description: '連續訓練 3 天', check: (stats: any) => stats.consecutiveDays >= 3 },
    { id: 'level_10', name: '中級觀察員', shapeIndex: 3, description: '等級達到 10 級', check: (stats: any) => Math.floor(Math.sqrt(stats.totalXP / 100)) + 1 >= 10 },
    { id: 'pro_trainer', name: '訓練狂人', shapeIndex: 4, description: '累計訓練 60 分鐘以上', check: (stats: any) => stats.totalTimeMinutes >= 60 },
    { id: 'high_scorer', name: '神準之眼', shapeIndex: 5, description: '歷史最高分 3500 分以上', check: (stats: any) => stats.highScore >= 3500 },
];

const isUnlocked = (ach: any) => {
    return ach.check(persistence.stats.value);
};

const unlockedCount = computed(() => {
    return achievements.filter(isUnlocked).length;
});

onMounted(() => {
    // 使用並行執行 (Parallel)，確保統計數據與使用者資訊同時開始抓取
    Promise.all([
        persistence.loadStats(),
        supabase.auth.getUser().then(({ data }) => {
            if (data.user?.created_at) {
                manualDate.value = data.user.created_at;
            }
        })
    ]).catch(e => console.error('Data loading failed:', e));
});
</script>

<style scoped>
</style>
