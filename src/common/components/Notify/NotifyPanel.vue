<script lang="ts" setup>
import type { NotificationItem } from "@@/apis/notifications/type"

/**
 * 通知面板内容（桌面下拉 / 移动端全屏抽屉共用）
 * - 职责：渲染最新通知列表（类型徽标 + 摘要 + 时间 + 未读点）与「查看通知历史」入口
 * - 入口：Notify/index.vue 桌面 el-popover、移动 el-drawer 复用，保证两端数据结构一致
 * - 不请求接口：列表与加载态由宿主传入，点击后 emit 给宿主处理跳转
 * - 差异：传 height 时用 el-scrollbar 固定高度（桌面 360px），移动端不传由抽屉整体滚动
 */
withDefaults(defineProps<{
  /** 最新通知列表 */
  list: NotificationItem[]
  /** 加载中 */
  loading?: boolean
  /** 滚动区高度，桌面下拉固定 360px；移动端不传 */
  height?: string
  /** 是否渲染底部「查看通知历史」，移动端由抽屉底部按钮代替 */
  showHistory?: boolean
}>(), {
  loading: false,
  height: "",
  showHistory: true
})

const emit = defineEmits<{
  /** 点击具体通知 */
  select: [item: NotificationItem]
  /** 点击查看通知历史 */
  history: []
}>()

/** 消息摘要：alert 取 analysis.summary / 触发原因；pipeline/cd 按 content 字段拼接；其余取 text 摘要，未知结构退回原文 JSON */
function itemBrief(item: NotificationItem): string {
  const c = (item.content || {}) as {
    text?: string
    message?: string
    trigger_reason?: string
    analysis?: { summary?: string }
  }
  if (item.type === "alert") {
    return c.analysis?.summary || c.trigger_reason || "服务器指标异常"
  }
  if (item.type === "pipeline" || item.type === "cd") {
    return collabBrief(item.content)
  }
  return c.text || c.message || rawText(item.content)
}

/** pipeline/cd 通知摘要：按契约 content 的 project/skill/stage/status/message 拼接 */
function collabBrief(content: Record<string, unknown>): string {
  const c = (content || {}) as {
    project?: string
    skill?: string
    stage?: string
    status?: string
    message?: string
    text?: string
  }
  const parts = [c.project, c.skill, c.stage, c.status].filter((v): v is string => Boolean(v))
  if (c.message) parts.push(c.message)
  if (parts.length) return parts.join(" · ")
  // 结构不符（旧数据 / 未知来源）时退回 text/message，再退化为原文 JSON
  return c.text || c.message || rawText(content)
}

/** content 原文兜底：序列化异常时返回占位文案，保证下拉渲染不抛错 */
function rawText(content: unknown): string {
  try {
    return JSON.stringify(content) || "-"
  } catch {
    return "-"
  }
}

function typeTagType(type: string) {
  if (type === "alert") return "danger"
  if (type === "pipeline") return "primary"
  if (type === "cd") return "success"
  return "warning"
}

function typeLabel(type: string) {
  if (type === "alert") return "告警"
  if (type === "system") return "系统消息"
  if (type === "pipeline") return "进度"
  if (type === "cd") return "部署"
  // 前端枚举落后于后端时不让标签空着，直接回显原类型值
  return type || "未知类型"
}
</script>

<template>
  <div class="notify-panel">
    <el-scrollbar v-loading="loading" :height="height || undefined">
      <div v-if="!list.length" class="notify-empty">
        <el-empty :image-size="60" description="暂无消息" />
      </div>
      <div
        v-for="item in list"
        :key="item.id"
        class="notify-item"
        :class="item.type"
        @click="emit('select', item)"
      >
        <div class="item-head">
          <el-tag size="small" :type="typeTagType(item.type)">
            {{ typeLabel(item.type) }}
          </el-tag>
          <span v-if="!item.is_read" class="item-unread-dot" />
          <span class="item-time">{{ item.created_at }}</span>
        </div>
        <div class="item-brief">
          {{ itemBrief(item) }}
        </div>
      </div>
    </el-scrollbar>
    <div v-if="showHistory" class="notify-history">
      <el-button link @click="emit('history')">
        查看通知历史
      </el-button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.notify-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.notify-empty {
  padding: 16px 0;
}
.notify-item {
  padding: 8px 6px;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.2s;
  &:hover {
    background-color: var(--el-fill-color-light);
  }
  &.alert {
    border-left: 3px solid var(--el-color-danger);
  }
  .item-head {
    display: flex;
    align-items: center;
    gap: 6px;
    .item-unread-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--el-color-danger);
      flex-shrink: 0;
    }
    .item-time {
      margin-left: auto;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
  .item-brief {
    margin-top: 4px;
    font-size: 12.5px;
    color: var(--el-text-color-regular);
    line-height: 1.5;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
}
.notify-history {
  text-align: center;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color);
}

// 移动端抽屉里放大触摸目标与字号（仅 <992px 生效，桌面下拉样式不变）
@media (max-width: 991px) {
  .notify-item {
    min-height: 44px;
    padding: 10px 6px;
    .item-brief {
      font-size: 14px;
    }
  }
}
</style>
