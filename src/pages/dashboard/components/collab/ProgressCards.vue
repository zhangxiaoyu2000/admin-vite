<script lang="ts" setup>
import type { ProgressDetail, ProgressSkill, ProgressStage, ProgressStatus, ProgressSummaryItem } from "@@/apis/ai/type"
import { progressSummaryApi } from "@@/apis/ai"
import { formatDateTime } from "@@/utils/datetime"
import { useSseStore } from "@/pinia/stores/sse"

/**
 * 首页进度卡片
 * - 入口：dashboard 首页（全部项目）；项目详情 AI 区（传入 projectId 时只展示该项目）
 * - 数据：GET /v1/progress/summary 拉取摘要（按 project_id 聚合），订阅 /events 的 progress 事件后刷新
 * - SSE：复用全局 sse store 的 progressVersion 信号（不另开连接，卸载不关闭全局连接），按 lastProgress.project_id 判断刷新
 * - 失败态：接口失败显示「加载失败」+ 重试；SSE 静默刷新失败保留旧数据
 * - 点击卡片只 emit project-select（项目 ID），由宿主决定切换会话与跳转；project_name 仅展示
 */

const props = defineProps<{
  /** 只展示该项目 ID（不传 = 全部项目） */
  projectId?: number
}>()

const emit = defineEmits<{
  /** 点击卡片（参数为项目 ID，宿主按此切换会话列表） */
  projectSelect: [projectId: number]
}>()

/** 卡片是否处于首次/重试加载中 */
const loading = ref(false)

/** 接口失败态（仅在非静默加载时进入） */
const failed = ref(false)

/** 全量项目摘要（按 props.projectId 在展示层过滤） */
const items = ref<ProgressSummaryItem[]>([])

const sseStore = useSseStore()

// #region 展示映射
const SKILL_LABELS: Record<ProgressSkill, string> = {
  "frontend-pipeline": "前端流水线",
  "backend-pipeline": "后端流水线",
  "issue-split": "需求拆分",
  "pr-review": "PR 审核"
}

const STAGE_LABELS: Record<ProgressStage, string> = {
  requirement: "需求",
  develop: "开发",
  review: "审核",
  merge: "合并",
  done: "完成",
  failed: "失败"
}

const STATUS_LABELS: Record<ProgressStatus, string> = {
  started: "已开始",
  running: "进行中",
  finished: "已完成",
  failed: "失败"
}

/** 后端返回未知枚举时回退原始值，避免卡片空白 */
function skillLabel(skill: string) {
  return SKILL_LABELS[skill as ProgressSkill] || skill
}

function stageLabel(stage: string) {
  return STAGE_LABELS[stage as ProgressStage] || stage
}

function statusLabel(status: string) {
  return STATUS_LABELS[status as ProgressStatus] || status
}

/** 当前阶段标签颜色：完成绿、失败红、审核/合并黄，其余主色 */
function stageTagType(stage: string) {
  switch (stage) {
    case "done":
      return "success"
    case "failed":
      return "danger"
    case "review":
    case "merge":
      return "warning"
    default:
      return "primary"
  }
}

function statusTagType(status: string) {
  switch (status) {
    case "finished":
      return "success"
    case "failed":
      return "danger"
    case "running":
      return "primary"
    default:
      return "info"
  }
}

/** 进行中事件概要：按 issue / pr / message 的非空字段拼接（如 "#12 · #34 · 实现登录页"），全空兜底 "-" */
function detailText(detail: ProgressDetail | null) {
  if (!detail) return "-"
  const parts = [detail.issue, detail.pr, detail.message].filter(
    (part): part is string => typeof part === "string" && part.length > 0
  )
  return parts.length ? parts.join(" · ") : "-"
}

/** 传入 projectId 时只展示该项目（名称仅展示，过滤用 id） */
const visibleItems = computed(() => {
  if (props.projectId === undefined) return items.value
  return items.value.filter(item => item.project_id === props.projectId)
})
// #endregion

// #region 数据加载与实时刷新
/** 拉取摘要；silent 用于 SSE 触发的后台刷新（失败保留旧数据，不打扰用户） */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    items.value = await progressSummaryApi()
    failed.value = false
  } catch {
    // 拦截器已统一弹错；非静默失败进失败态并清空，静默刷新失败保留旧数据
    if (!silent) {
      items.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}

let refreshTimer: ReturnType<typeof setTimeout> | null = null

/** progress 事件可能成批到达，合并为一次短延迟刷新，避免连续请求 */
function scheduleRefresh() {
  if (refreshTimer) return
  refreshTimer = setTimeout(() => {
    refreshTimer = null
    load(true)
  }, 300)
}

onMounted(() => {
  load()
})

onBeforeUnmount(() => {
  // 只清理自身的合并刷新定时器；全局 SSE 连接由 sse store / 路由守卫管理
  if (refreshTimer) {
    clearTimeout(refreshTimer)
    refreshTimer = null
  }
})

// 全局连接收到 progress 后递增版本号；本项目之外的事件无需刷新（按 project_id 匹配）
watch(() => sseStore.progressVersion, () => {
  const changedProject = sseStore.lastProgress?.project_id
  if (props.projectId !== undefined && changedProject !== undefined && changedProject !== props.projectId) return
  scheduleRefresh()
})

// 宿主切换项目时组件会被复用，重新拉一次保证该项目数据完整
watch(() => props.projectId, () => {
  load()
})
// #endregion

function handleSelect(item: ProgressSummaryItem) {
  emit("projectSelect", item.project_id)
}
</script>

<template>
  <div class="progress-cards">
    <!-- 加载中：骨架占位，避免布局跳动 -->
    <el-row v-if="loading" :gutter="12">
      <el-col v-for="n in 3" :key="n" :xs="24" :md="12" :lg="8">
        <el-card shadow="never" class="card">
          <el-skeleton :rows="4" animated />
        </el-card>
      </el-col>
    </el-row>

    <!-- 失败态：接口异常时给出重试入口 -->
    <div v-else-if="failed" class="state">
      <span class="state-text">加载失败</span>
      <el-button size="small" type="primary" @click="load()">
        重试
      </el-button>
    </div>

    <!-- 空态：无任何项目进度 -->
    <el-empty v-else-if="!visibleItems.length" :image-size="60" description="暂无项目进度" />

    <el-row v-else :gutter="12">
      <el-col v-for="item in visibleItems" :key="item.project_id" :xs="24" :md="12" :lg="8">
        <el-card shadow="hover" class="card" @click="handleSelect(item)">
          <div class="card-head">
            <span class="project" :title="item.project_name || `项目 #${item.project_id}`">{{ item.project_name || `项目 #${item.project_id}` }}</span>
            <el-tag :type="stageTagType(item.current_stage)" size="small">
              {{ stageLabel(item.current_stage) }}
            </el-tag>
          </div>
          <div class="last-event">
            最近事件 {{ formatDateTime(item.last_event_at, "MM-DD HH:mm") }}
          </div>

          <div class="section-title">
            进行中事件
          </div>
          <div v-if="item.running.length" class="running">
            <div v-for="(run, index) in item.running" :key="index" class="running-item">
              <el-tag size="small" effect="plain">
                {{ skillLabel(run.skill) }}
              </el-tag>
              <span class="stage">{{ stageLabel(run.stage) }}</span>
              <span class="message">{{ detailText(run.detail) }}</span>
            </div>
          </div>
          <div v-else class="placeholder">
            暂无进行中事件
          </div>

          <div class="section-title">
            最近事件
          </div>
          <div v-if="item.recent.length" class="recent">
            <div v-for="(event, index) in item.recent" :key="index" class="recent-item">
              <span class="time">{{ formatDateTime(event.created_at, "MM-DD HH:mm") }}</span>
              <span class="skill">{{ skillLabel(event.skill) }}</span>
              <span class="stage">{{ stageLabel(event.stage) }}</span>
              <el-tag :type="statusTagType(event.status)" size="small">
                {{ statusLabel(event.status) }}
              </el-tag>
            </div>
          </div>
          <div v-else class="placeholder">
            暂无最近事件
          </div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<style lang="scss" scoped>
.progress-cards {
  .card {
    margin-bottom: 12px;
    cursor: pointer;
    transition: border-color 0.2s;
    &:hover {
      border-color: var(--el-color-primary);
    }
  }
  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    .project {
      overflow: hidden;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
  .last-event {
    margin-top: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .section-title {
    margin: 12px 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-regular);
  }
  .running-item,
  .recent-item {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
    font-size: 12px;
  }
  .running-item {
    .message {
      overflow: hidden;
      color: var(--el-text-color-secondary);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
  .recent-item {
    .time {
      flex-shrink: 0;
      color: var(--el-text-color-secondary);
    }
    .skill {
      flex-shrink: 0;
    }
    .stage {
      flex: 1;
      color: var(--el-text-color-secondary);
    }
  }
  .placeholder {
    font-size: 12px;
    color: var(--el-text-color-placeholder);
  }
  .state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 24px 0;
    .state-text {
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }
  }
}
</style>
