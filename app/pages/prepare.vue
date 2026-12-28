<template>
    <div class="flex-1 flex flex-col px-4 overflow-hidden relative">
        <!-- Top Calibration Tip (Minimal Style) -->
        <div class="pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-center">
            <div class="flex items-center space-x-2 bg-on-surface/[0.03] px-4 py-2 rounded-full border border-on-surface/[0.05]">
                <Icon name="material-symbols:wb-sunny-outline" size="16" class="text-on-surface/40" />
                <span class="text-[11px] font-medium text-on-surface-variant tracking-wide uppercase">
                    建議亮度 80% • 距離 30cm
                </span>
            </div>
        </div>

        <!-- Main Content -->
        <div class="flex-1 flex flex-col items-center justify-center space-y-12">
            <!-- Text Content -->
            <div class="space-y-4 w-full lg:text-center">
                <h2 class="headline-lg-emphasis text-on-surface-variant">準備好放鬆了嗎？</h2>
                <p class="headline-sm text-on-surface-variant">
                    請盡量在微光環境中使用
                </p>
            </div>

            <!-- Action Button -->
            <div class="w-full max-w-md mx-auto">
                <Buttons buttonStyle="Bordered - Prominent" size="Large" label="開始" @click="startGame" />
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { watch } from 'vue';
import { useRouter } from 'vue-router';
import { useGamePersistence } from '~/composables/useGamePersistence';

const router = useRouter();
const persistence = useGamePersistence();
const user = useSupabaseUser();

// The app opens here, so sync from this page: progress made offline is sent without waiting for
// the user to open another page. The session may only be verified after the page is shown.
watch(() => user.value?.sub, (userId) => {
    if (userId) void persistence.loadStats();
}, { immediate: true });

const startGame = () => {
    router.push('/task/game-grid');
};
</script>
