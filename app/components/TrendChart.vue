<template>
  <div class="w-full bg-surface-container-low rounded-3xl p-6 space-y-4 border border-outline-variant/30">
    <div class="flex items-center justify-between">
      <h4 class="title-sm-emphasis text-on-surface-variant uppercase tracking-wider">準確度趨勢</h4>
      <span class="label-md text-primary font-bold">過去 7 天</span>
    </div>

    <!-- Chart: read as one image; without data the empty state text is read instead -->
    <div class="relative w-full mt-4" :role="points.length ? 'img' : undefined"
      :aria-label="points.length ? summary : undefined">
      <div class="relative w-full h-32">
        <svg aria-hidden="true" class="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 40" preserveAspectRatio="none">
          <!-- Grid Lines：0%、50%、100% -->
          <line v-for="y in [0, 20, 40]" :key="y" x1="0" :y1="y" x2="100" :y2="y" stroke="currentColor"
            stroke-width="1" vector-effect="non-scaling-stroke" class="text-outline-variant/50" />

          <!-- Area Under Curve -->
          <path v-if="areaPath" :d="areaPath" fill="url(#trendChartGradient)" class="opacity-20" />

          <!-- Line Path -->
          <path v-if="linePath" :d="linePath" fill="none" stroke="currentColor" stroke-width="2"
            vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" class="text-primary" />

          <!-- Gradient Definition -->
          <defs>
            <linearGradient id="trendChartGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--color-primary)" stop-opacity="0.8" />
              <stop offset="100%" stop-color="var(--color-primary)" stop-opacity="0" />
            </linearGradient>
          </defs>
        </svg>

        <!-- Data Points：用 HTML 畫，避免 SVG 被拉伸時圓點變成橢圓 -->
        <span v-for="p in points" :key="p.index"
          class="absolute w-2 h-2 -ml-1 -mt-1 rounded-full bg-primary"
          :style="{ left: `${p.x}%`, top: `${(p.y / 40) * 100}%` }" />

        <!-- Empty State -->
        <div v-if="points.length === 0" class="absolute inset-0 flex items-center justify-center">
          <span class="body-sm text-on-surface-variant">這 7 天還沒有訓練紀錄</span>
        </div>
      </div>

      <!-- X-Axis Labels -->
      <div class="flex justify-between mt-2" aria-hidden="true">
        <span v-for="(label, i) in labels" :key="i"
          class="w-0 flex justify-center text-[10px] text-on-surface-variant font-medium whitespace-nowrap">{{ label }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  // 每天的平均準確度（0–100），沒有訓練的日子傳 null，圖上不畫點
  data: (number | null)[];
  // X 軸標籤，數量與 data 相同
  labels: string[];
  // Screen reader text for the values in the chart
  summary: string;
}>();

// 將 0-100 的數據映射到 SVG 的 0-40 座標 (y 反轉)，只保留有資料的日子
const points = computed(() => {
  const lastIndex = Math.max(props.data.length - 1, 1);
  return props.data.flatMap((val, index) => {
    if (val === null) return [];
    const clamped = Math.min(100, Math.max(0, val));
    return [{ index, x: (index * 100) / lastIndex, y: 40 - clamped * 0.4 }];
  });
});

// 建立 SVG 路徑 (使用二次貝茲曲線達到平滑效果)；少於兩個點時不畫線
const linePath = computed(() => {
  const pts = points.value;
  if (pts.length < 2) return '';
  let path = `M ${pts[0]!.x} ${pts[0]!.y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i]!;
    const p1 = pts[i + 1]!;
    const cpX = (p0.x + p1.x) / 2;
    path += ` Q ${cpX} ${p0.y}, ${p1.x} ${p1.y}`;
  }
  return path;
});

const areaPath = computed(() => {
  const pts = points.value;
  if (linePath.value === '') return '';
  return `${linePath.value} L ${pts[pts.length - 1]!.x} 40 L ${pts[0]!.x} 40 Z`;
});
</script>
