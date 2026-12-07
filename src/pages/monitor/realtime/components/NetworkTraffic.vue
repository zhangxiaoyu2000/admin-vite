<script lang="ts" setup>
import type { StatusSnapshot } from "@@/apis/monitor/type"
import { fmtBytes } from "@@/utils/format"

const props = defineProps<{ status: StatusSnapshot }>()

const samples = ref<Array<{ rx: number, tx: number, time: number }>>([])
const limit = 30

function rate(value: unknown) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, n) : 0
}

watch(() => props.status, (status) => {
  if (!status.network) return
  samples.value = [...samples.value, {
    rx: rate(status.network.rx_bytes_per_sec),
    tx: rate(status.network.tx_bytes_per_sec),
    time: Date.now()
  }].slice(-limit)
}, { immediate: true })

const maxRate = computed(() => Math.max(1, ...samples.value.flatMap(sample => [sample.rx, sample.tx])))

function sampleTime(time: number | undefined) {
  return time == null ? "--:--:--" : new Date(time).toLocaleTimeString("zh-CN", { hour12: false })
}

function points(key: "rx" | "tx") {
  return samples.value.map((sample, index) => {
    const x = samples.value.length === 1 ? 0 : index * 100 / (samples.value.length - 1)
    const y = 38 - sample[key] / maxRate.value * 34
    return `${x},${y}`
  }).join(" ")
}
</script>

<template>
  <section class="network-card">
    <div class="heading">
      <span>实时网络</span>
      <span class="interface">{{ status.network?.interface || "未知网卡" }}</span>
    </div>
    <div class="rates">
      <div class="rate download">
        <span class="label">↓ 下载</span>
        <strong>{{ fmtBytes(status.network?.rx_bytes_per_sec) }}</strong>
      </div>
      <div class="rate upload">
        <span class="label">↑ 上传</span>
        <strong>{{ fmtBytes(status.network?.tx_bytes_per_sec) }}</strong>
      </div>
    </div>
    <div class="plot">
      <div class="y-axis">
        <span>{{ fmtBytes(maxRate) }}</span>
        <span>{{ fmtBytes(maxRate / 2) }}</span>
        <span>0 B/s</span>
      </div>
      <div class="plot-body">
        <svg class="chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="本次页面访问期间的下载和上传速率趋势">
          <path d="M 0 4 H 100 M 0 21 H 100 M 0 38 H 100 M 0 4 V 38" class="grid" />
          <polyline v-if="samples.length > 1" :points="points('rx')" class="line rx" />
          <polyline v-if="samples.length > 1" :points="points('tx')" class="line tx" />
        </svg>
        <div class="x-axis">
          <span>{{ sampleTime(samples[0]?.time) }}</span>
          <span v-if="samples.length > 1">{{ sampleTime(samples[samples.length - 1]?.time) }}</span>
        </div>
      </div>
    </div>
    <div class="caption">
      最近 {{ samples.length }} 次采样 · 离开页面后重新积累
    </div>
  </section>
</template>

<style lang="scss" scoped>
.network-card {
  padding: 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-fill-color-extra-light);
}
.heading {
  display: flex;
  justify-content: space-between;
  font-weight: 600;
}
.interface,
.caption {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: normal;
}
.rates {
  display: flex;
  flex-wrap: wrap;
  gap: 20px 56px;
  margin: 14px 0;
}
.rate {
  display: flex;
  flex-direction: column;
  gap: 4px;
  strong {
    font-size: 20px;
    color: var(--el-text-color-primary);
  }
}
.download .label {
  color: var(--el-color-primary);
}
.upload .label {
  color: var(--el-color-success);
}
.plot {
  display: flex;
  gap: 8px;
}
.y-axis {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-end;
  flex: 0 0 85px;
  height: 85px;
  padding-top: 4px;
  color: var(--el-text-color-secondary);
  font-size: 11px;
}
.plot-body {
  flex: 1;
  min-width: 0;
}
.chart {
  display: block;
  width: 100%;
  height: 100px;
}
.x-axis {
  display: flex;
  justify-content: space-between;
  color: var(--el-text-color-secondary);
  font-size: 11px;
}
.grid {
  fill: none;
  stroke: var(--el-border-color-lighter);
  stroke-width: 0.3;
  vector-effect: non-scaling-stroke;
}
.line {
  fill: none;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
  stroke-linejoin: round;
}
.rx {
  stroke: var(--el-color-primary);
}
.tx {
  stroke: var(--el-color-success);
}
.caption {
  margin-top: 8px;
  text-align: right;
}

// 移动端（<992px）：收紧留白、缩窄纵轴，让趋势图完整落在单列卡片内
@media (max-width: 991px) {
  .network-card {
    padding: 12px;
  }
  .rates {
    gap: 12px 24px;
    margin: 10px 0;
  }
  .rate strong {
    font-size: 18px;
  }
  .heading {
    flex-wrap: wrap;
    gap: 4px;
  }
  .plot {
    gap: 6px;
  }
  .y-axis {
    flex: 0 0 62px;
    font-size: 10px;
  }
  .chart {
    height: 80px;
  }
  .caption {
    text-align: left;
    line-height: 1.5;
  }
}
</style>
