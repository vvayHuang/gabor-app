<template>
    <div class="flex-1 flex flex-col px-4 space-y-8 text-on-background">
        <!-- Header Section -->
        <ToolbarTop headline="如何遊玩" type="title" />

        <div class="flex-1 flex flex-col">
            <div class="space-y-4">
                <div class="space-y-2">
                    <h2 class="title-md-emphasis text-on-background">什麼是蓋博符號？</h2>
                    <p class="body-md text-on-surface-variant">
                        蓋博符號是視覺研究常用的條紋圖案。練習時，從相似的條紋中找出角度不同的那一個。
                    </p>
                </div>
            </div>

            <!-- Carousel Component -->
            <TutorialCarousel class="flex-1" />
        </div>

        <!-- Bottom Action Area -->
        <div class="w-full max-w-md md:max-w-2xl mx-auto px-0 md:px-6 pb-32 lg:pb-[calc(16px+env(safe-area-inset-bottom))]">
            <Buttons buttonStyle="Bordered - Prominent" size="Large" label="我準備好了" to="/prepare" />
        </div>
    </div>
</template>

<script setup lang="ts">
// Nuxt will automatically import TutorialCarousel and ToolbarTop components
</script>
