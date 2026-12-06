<script lang="ts" setup>
import type { BoxStatsItem } from "@@/apis/platform/type"
import { getPlatformBoxStatsApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { barColor } from "@@/utils/format"
import { formatBytes, formatGb, formatMb, percentOf } from "../utils"

/**
 * 盒子资源抽屉
 * - 入口：主机详情 → 主机上盒子列表的「资源」按钮
 * - 接口：GET /v1/platform/boxes/{box_id}/stats（契约三·项目生命周期与盒子）
 * - 失败由拦截器统一弹错，本组件仅维护失败态并提供重试
 */
const props = defineProps<{
  /** 抽屉显隐 */
  modelValue: boolean
  /** 目标盒子 ID */
  boxId: string
}>()

const emit = defineEmits<{
  "update:modelValue": [value: boolean]
}>()

const { isMobile } = useDevice()

const visible = computed({
  get: () => props.modelValue,
  set: value => emit("update:modelValue", value)
})

const loading = ref(false)

const failed = ref(false)

const stats = ref<BoxStatsItem | null>(null)

async function load() {
  if (!props.boxId) {
    return
  }
  loading.value = true
  failed.value = false
  try {
    stats.value = await getPlatformBoxStatsApi(props.boxId)
  } catch {
    // 拦截器已自动弹错；保留旧数据并展示失败态重试
    failed.value = true
  } finally {
    loading.value = false
  }
}

watch(visible, (open) => {
  if (open) {
    load()
  } else {
    stats.value = null
    failed.value = false
  }
})
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="`资源 - ${boxId}`"
    :size="isMobile ? '100%' : '480px'"
    :append-to-body="true"
  >
    <div class="stats-toolbar">
      <el-button type="primary" :loading="loading" @click="load()">
        刷新
      </el-button>
    </div>

    <div v-loading="loading" class="stats-body">
      <el-alert
        v-if="failed && !loading"
        type="error"
        :closable="false"
        class="stats-failed"
      >
        <template #title>
          资源数据加载失败
          <el-button link type="primary" @click="load()">
            重试
          </el-button>
        </template>
      </el-alert>

      <el-descriptions v-if="stats" :column="1" border>
        <el-descriptions-item label="CPU 使用率">
          <div class="stat-line">
            <el-progress
              class="stat-progress"
              :percentage="percentOf(stats.cpu_percent, 100)"
              :stroke-width="8"
              :show-text="false"
              :color="barColor(percentOf(stats.cpu_percent, 100))"
            />
            <span class="stat-value">{{ stats.cpu_percent.toFixed(1) }}%</span>
          </div>
        </el-descriptions-item>
        <el-descriptions-item label="内存">
          <div class="stat-line">
            <el-progress
              class="stat-progress"
              :percentage="percentOf(stats.memory_used_mb, stats.memory_limit_mb)"
              :stroke-width="8"
              :show-text="false"
              :color="barColor(percentOf(stats.memory_used_mb, stats.memory_limit_mb))"
            />
            <span class="stat-value">{{ formatMb(stats.memory_used_mb) }} / {{ formatMb(stats.memory_limit_mb) }}</span>
          </div>
        </el-descriptions-item>
        <el-descriptions-item label="磁盘">
          <div class="stat-line">
            <el-progress
              class="stat-progress"
              :percentage="percentOf(stats.disk_used_gb, stats.disk_limit_gb)"
              :stroke-width="8"
              :show-text="false"
              :color="barColor(percentOf(stats.disk_used_gb, stats.disk_limit_gb))"
            />
            <span class="stat-value">{{ formatGb(stats.disk_used_gb) }} / {{ formatGb(stats.disk_limit_gb) }}</span>
          </div>
        </el-descriptions-item>
        <el-descriptions-item label="网络接收">
          {{ formatBytes(stats.network_rx_bytes) }}
        </el-descriptions-item>
        <el-descriptions-item label="网络发送">
          {{ formatBytes(stats.network_tx_bytes) }}
        </el-descriptions-item>
      </el-descriptions>
    </div>
  </el-drawer>
</template>

<style lang="scss" scoped>
.stats-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}
.stats-body {
  min-height: 200px;
}
.stats-failed {
  margin-bottom: 12px;
}
.stat-line {
  display: flex;
  align-items: center;
  gap: 10px;
}
.stat-progress {
  flex: 1;
  min-width: 80px;
}
.stat-value {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-regular);
  white-space: nowrap;
}

@media (max-width: 991px) {
  .stats-toolbar .el-button {
    width: 100%;
    min-height: 44px;
    margin: 0;
  }
}
</style>
