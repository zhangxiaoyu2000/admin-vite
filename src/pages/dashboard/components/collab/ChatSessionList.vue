<script lang="ts" setup>
import type { AiChatItem } from "@@/apis/ai/type"
import { formatDateTime } from "@@/utils/datetime"

/**
 * 需求分析会话列表
 * - 入口：首页「进度与对话」页签的聊天区左栏
 * - 数据：父组件拉取 GET /v1/ai-chats 后传入，本组件按 project_id 分组与排序，project_name 仅展示
 * - 交互：点击会话 emit select；「新建会话」emit create；项目筛选可清除
 * - 失败态：父组件传 failed，本组件给出重试入口（错误提示由接口拦截器统一处理）
 */

const props = defineProps<{
  /** 会话列表（已按当前项目过滤） */
  chats: AiChatItem[]
  /** 列表是否加载中 */
  loading: boolean
  /** 列表是否加载失败 */
  failed: boolean
  /** 当前筛选的项目 ID（不传=全部项目） */
  projectId?: number
  /** 当前筛选的项目名称（仅展示，缺失时回退「项目 #id」） */
  projectName?: string
  /** 当前选中的会话 ID */
  selectedId: number | null
}>()

const emit = defineEmits<{
  /** 选中会话 */
  select: [chatId: number]
  /** 打开新建会话弹窗 */
  create: []
  /** 清除项目筛选 */
  clearProject: []
  /** 重新加载列表 */
  retry: []
}>()

/** 当前筛选项目的展示名（名称只用于展示，关联键仍是 project_id） */
const filterLabel = computed(() => {
  if (props.projectId === undefined) return ""
  return props.projectName || `项目 #${props.projectId}`
})

/** 按 project_id 分组，组内按最近消息时间倒序（新会话/新消息靠前） */
const groups = computed(() => {
  const map = new Map<number, AiChatItem[]>()
  for (const chat of props.chats) {
    const list = map.get(chat.project_id) || []
    list.push(chat)
    map.set(chat.project_id, list)
  }
  return Array.from(map.entries()).map(([projectId, chats]) => ({
    projectId,
    projectName: chats.find(chat => chat.project_name)?.project_name || "",
    chats: [...chats].sort((a, b) => (b.last_message_at || "").localeCompare(a.last_message_at || ""))
  }))
})

/** 会话时间兜底：优先最近消息时间，缺失时退回创建时间 */
function timeText(chat: AiChatItem) {
  const value = chat.last_message_at || chat.created_at
  return value ? formatDateTime(value, "MM-DD HH:mm") : "-"
}
</script>

<template>
  <el-card shadow="never" class="session-list">
    <template #header>
      <div class="head">
        <span class="title">需求会话</span>
        <el-button size="small" type="primary" @click="emit('create')">
          新建会话
        </el-button>
      </div>
      <div v-if="projectId !== undefined" class="filter">
        <span class="filter-label">项目筛选</span>
        <el-tag size="small" closable :title="filterLabel" @close="emit('clearProject')">
          {{ filterLabel }}
        </el-tag>
      </div>
    </template>

    <el-skeleton v-if="loading" :rows="6" animated />

    <div v-else-if="failed" class="state">
      <span class="state-text">会话列表加载失败</span>
      <el-button size="small" type="primary" @click="emit('retry')">
        重试
      </el-button>
    </div>

    <el-empty
      v-else-if="!chats.length"
      :image-size="56"
      :description="projectId !== undefined ? `项目「${filterLabel}」暂无会话` : '暂无会话'"
    >
      <el-button size="small" type="primary" @click="emit('create')">
        新建会话
      </el-button>
    </el-empty>

    <div v-else class="groups">
      <div v-for="group in groups" :key="group.projectId" class="group">
        <div class="group-title" :title="group.projectName || `项目 #${group.projectId}`">
          {{ group.projectName || `项目 #${group.projectId}` }}
        </div>
        <div
          v-for="chat in group.chats"
          :key="chat.id"
          class="chat-item"
          :class="{ active: chat.id === selectedId }"
          @click="emit('select', chat.id)"
        >
          <div class="chat-head">
            <span class="chat-title" :title="chat.title">{{ chat.title || `会话 #${chat.id}` }}</span>
            <el-tag :type="chat.status === 'closed' ? 'info' : 'success'" size="small">
              {{ chat.status === "closed" ? "已关闭" : "进行中" }}
            </el-tag>
          </div>
          <div class="chat-time">
            {{ timeText(chat) }}
          </div>
        </div>
      </div>
    </div>
  </el-card>
</template>

<style lang="scss" scoped>
.session-list {
  display: flex;
  flex-direction: column;
  height: 100%;
  :deep(.el-card__body) {
    flex: 1;
    overflow-y: auto;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    .title {
      font-weight: 600;
    }
  }
  .filter {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
    .filter-label {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
  .group {
    margin-bottom: 12px;
  }
  .group-title {
    padding: 2px 4px;
    overflow: hidden;
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chat-item {
    padding: 8px;
    margin-top: 4px;
    cursor: pointer;
    border: 1px solid transparent;
    border-radius: 6px;
    transition:
      background-color 0.2s,
      border-color 0.2s;
    &:hover {
      background: var(--el-fill-color-light);
    }
    &.active {
      background: var(--el-color-primary-light-9);
      border-color: var(--el-color-primary-light-5);
    }
    .chat-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      .chat-title {
        overflow: hidden;
        font-size: 13px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
    .chat-time {
      margin-top: 2px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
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

/* 移动端：列表作为单列视图铺满宽度，列表项/按钮满足 44px 触摸高度（桌面端不变） */
@media (max-width: 991px) {
  .session-list {
    height: auto;
    :deep(.el-card__header) {
      padding: 8px 10px;
    }
    :deep(.el-card__body) {
      padding: 8px 10px;
      // 移动端整页滚动，列表自身不再单独出滚动条
      overflow: visible;
    }
    .head {
      flex-wrap: wrap;
      .el-button {
        width: 100%;
        min-height: 44px;
      }
    }
    .chat-item {
      min-height: 44px;
      padding: 10px 8px;
    }
    .state,
    :deep(.el-empty) {
      .el-button {
        width: 100%;
        min-height: 44px;
      }
    }
  }
}
</style>
