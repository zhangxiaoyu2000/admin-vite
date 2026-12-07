<script lang="ts" setup>
import type { BoxLogsResponseData, GetPlatformBoxLogsRequestData } from "@@/apis/platform/type"
import { getPlatformBoxLogsApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import dayjs from "dayjs"

/**
 * 盒子日志抽屉
 * - 入口：主机详情 → 主机上盒子列表的「日志」按钮
 * - 接口：GET /v1/platform/boxes/{box_id}/logs（契约三·项目生命周期与盒子），支持 tail 与 since
 * - 失败由拦截器统一弹错，本组件仅维护失败态并提供重试；日志为空时展示空态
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

/** tail 可选项：契约默认 200 行 */
const tailOptions = [100, 200, 500, 1000]

const tail = ref(200)

/** since 起始时间（本地选择，提交时转 RFC3339 UTC） */
const sinceDate = ref<Date | null>(null)

const loading = ref(false)

const failed = ref(false)

const data = ref<BoxLogsResponseData | null>(null)

/** since 入参：本地时间按契约要求格式化为 RFC3339 UTC（去掉毫秒） */
function buildSince() {
  if (!sinceDate.value) {
    return undefined
  }
  return dayjs(sinceDate.value).toISOString().replace(/\.\d{3}Z$/, "Z")
}

async function load() {
  if (!props.boxId) {
    return
  }
  loading.value = true
  failed.value = false
  try {
    const params: GetPlatformBoxLogsRequestData = { tail: tail.value }
    const since = buildSince()
    if (since) {
      params.since = since
    }
    data.value = await getPlatformBoxLogsApi(props.boxId, params)
  } catch {
    // 拦截器已自动弹错；保留旧日志并展示失败态重试
    failed.value = true
  } finally {
    loading.value = false
  }
}

// 打开抽屉时加载；tail / since 变更后重新拉取
watch(visible, (open) => {
  if (open) {
    load()
  } else {
    data.value = null
    failed.value = false
  }
})

watch([tail, sinceDate], () => {
  if (visible.value) {
    load()
  }
})

function resetFilters() {
  tail.value = 200
  sinceDate.value = null
}
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="`日志 - ${boxId}`"
    :size="isMobile ? '100%' : '640px'"
    :append-to-body="true"
  >
    <div class="logs-toolbar">
      <el-select v-model="tail" class="logs-tail" aria-label="日志末尾行数">
        <el-option v-for="option in tailOptions" :key="option" :label="`末尾 ${option} 行`" :value="option" />
      </el-select>
      <el-date-picker
        v-model="sinceDate"
        type="datetime"
        class="logs-since"
        placeholder="起始时间（可选）"
        aria-label="日志起始时间"
      />
      <el-button class="logs-reset" @click="resetFilters">
        重置
      </el-button>
      <el-button class="logs-refresh" type="primary" :loading="loading" @click="load()">
        刷新
      </el-button>
    </div>

    <div v-loading="loading" class="logs-body">
      <el-alert
        v-if="failed && !loading"
        type="error"
        :closable="false"
        class="logs-failed"
      >
        <template #title>
          日志加载失败
          <el-button link type="primary" @click="load()">
            重试
          </el-button>
        </template>
      </el-alert>
      <template v-if="data">
        <div class="logs-meta">
          <span>共 {{ data.lines.length }} 行</span>
          <el-tag v-if="data.truncated" size="small" type="warning">
            已按 tail 截断
          </el-tag>
        </div>
        <pre v-if="data.lines.length" class="logs-content">{{ data.lines.join("\n") }}</pre>
        <el-empty v-else :image-size="80" description="暂无日志" />
      </template>
    </div>
  </el-drawer>
</template>

<style lang="scss" scoped>
.logs-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.logs-tail {
  width: 150px;
}
.logs-since {
  min-width: 180px;
}
.logs-body {
  min-height: 240px;
}
.logs-failed {
  margin-bottom: 12px;
}
.logs-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.logs-content {
  margin: 0;
  padding: 12px;
  max-height: calc(100vh - 260px);
  overflow: auto;
  font-family: Consolas, Monaco, "Courier New", monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--el-fill-color-light);
  border-radius: 8px;
}

@media (max-width: 991px) {
  .logs-tail,
  .logs-since {
    width: 100%;
    min-width: 0;
  }
  .logs-reset,
  .logs-refresh {
    flex: 1;
    min-height: 44px;
    margin: 0;
  }
  .logs-content {
    max-height: calc(100vh - 340px);
  }
}
</style>
