<template>
  <div class="flex items-center justify-between py-4 w-full bg-transparent h-auto">
    <!-- Close Button: the ::before extends the tap area to 44px without changing how it looks -->
    <IconButton icon="material-symbols:close" size="x-small" icon-size="20" color-class="text-primary" class="shrink-0 relative before:absolute before:-inset-2"
      aria-label="離開訓練" @click="$emit('exit')" />

    <!-- Progress Bar -->
    <ProgressIndicators :current="current" :total="total" class="flex-1 ml-4" />
  </div>
</template>

<script setup lang="ts">
/**
 * TaskHeader 元件
 * 用於任務頁面的頂部工具列，包含退出按鈕與進度條。
 */
defineProps({
  current: {
    type: Number,
    required: true
  },
  total: {
    type: Number,
    required: true
  }
})

defineEmits(['exit'])
</script>
