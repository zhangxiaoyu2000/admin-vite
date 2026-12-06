<script lang="ts" setup>
import { barColor } from "@@/utils/format"

/**
 * 圆弧仪表（270° 弧形进度）
 * 替代 el-progress 进度条：SVG stroke-dasharray 实现，无第三方依赖
 */
const props = withDefaults(defineProps<{
  /** 0-100 */
  percentage: number
  /** 指标名称 */
  label: string
  /** 指标补充说明（如 4 核 / 16000MB） */
  sub?: string
  /** 画布尺寸（px） */
  size?: number
}>(), {
  size: 128,
  sub: ""
})

const pct = computed(() => Math.min(100, Math.max(0, props.percentage || 0)))

const color = computed(() => barColor(pct.value))

/** 半径与周长 */
const R = 40

const C = 2 * Math.PI * R

/** 270° 弧长（开口朝下） */
const ARC = 0.75 * C

const trackDash = `${ARC} ${C}`

const valueDash = computed(() => `${(ARC * pct.value) / 100} ${C}`)
</script>

<template>
  <div class="arc-gauge" :style="{ width: `${size}px` }">
    <svg viewBox="0 0 100 100" class="svg">
      <!-- 底轨 -->
      <circle
        cx="50" cy="50" :r="R"
        fill="none"
        stroke="var(--el-fill-color-dark)"
        stroke-width="9"
        stroke-linecap="round"
        :stroke-dasharray="trackDash"
        transform="rotate(135 50 50)"
      />
      <!-- 数值弧 -->
      <circle
        cx="50" cy="50" :r="R"
        fill="none"
        :stroke="color"
        stroke-width="9"
        stroke-linecap="round"
        :stroke-dasharray="valueDash"
        transform="rotate(135 50 50)"
        class="value-arc"
      />
      <text x="50" y="47" class="value" text-anchor="middle">{{ pct.toFixed(0) }}%</text>
      <text x="50" y="64" class="unit" text-anchor="middle">{{ label }}</text>
    </svg>
    <div v-if="sub" class="sub">{{ sub }}</div>
  </div>
</template>

<style lang="scss" scoped>
.arc-gauge {
  display: flex;
  flex-direction: column;
  align-items: center;
  // 容器过窄时（移动端单列卡片）按百分比收缩，避免固定 px 宽度溢出
  max-width: 100%;
}
.svg {
  width: 100%;
  height: auto;
  display: block;
}
.value-arc {
  transition: stroke-dasharray 0.6s ease;
}
.value {
  font-size: 20px;
  font-weight: 650;
  fill: var(--el-text-color-primary);
}
.unit {
  font-size: 9px;
  fill: var(--el-text-color-secondary);
}
.sub {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--el-text-color-secondary);
  text-align: center;
  max-width: 100%;
  overflow-wrap: anywhere;
}
</style>
