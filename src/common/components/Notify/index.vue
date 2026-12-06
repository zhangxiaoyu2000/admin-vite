<script lang="ts" setup>
import type { NotificationItem } from "@@/apis/notifications/type"
import { notificationsApi, unreadCountApi } from "@@/apis/notifications"
import { Bell } from "@element-plus/icons-vue"
import { useSseStore } from "@/pinia/stores/sse"

/**
 * 右上角消息按钮
 * - 下拉展示后端最新 10 条通知（GET /notifications?limit=10）：类型标签 + 摘要 + 时间 + 未读态
 * - 点击具体消息进入详情页 /message/{id}（进入即标记已读，已读只发生在详情页）
 * - 「查看通知历史」跳转消息列表页 /message
 * - 徽标：SSE alert/system 到达本地自增，面板打开时按 unread-count 校准；打开面板不再一键清零
 */
const router = useRouter()

const sseStore = useSseStore()

/** 下拉里的最新通知列表 */
const list = ref<NotificationItem[]>([])

const loading = ref(false)

/** 未读徽标数（SSE 到达本地自增 + 面板打开时校准） */
const badge = ref(0)

/** 面板宽度 */
const popoverWidth = 360

/** 面板里最多展示的条数 */
const PANEL_LIMIT = 10

// SSE alert/system 到达时本地自增徽标（sse store 只读，仅观察其消息列表长度变化）
const sseCount = computed(() => sseStore.entries.length + sseStore.alerts.length)
watch(sseCount, (nv, ov) => {
  if (nv > ov) badge.value += nv - ov
})

/** 面板打开：加载最新 10 条 + 按后端校准未读数 */
function handleOpen() {
  loadList()
  calibrateBadge()
}

/** 加载最新 10 条通知 */
async function loadList() {
  loading.value = true
  try {
    const data = await notificationsApi({ limit: PANEL_LIMIT })
    list.value = data.list
  } catch {
    // 错误提示已由拦截器统一弹出，这里只清空列表
    list.value = []
  } finally {
    loading.value = false
  }
}

/** 按后端 unread-count 校准徽标（失败静默，保留本地计数） */
async function calibrateBadge() {
  try {
    badge.value = (await unreadCountApi()).count
  } catch {}
}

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

/** 点击具体消息 → 详情页（详情页进入即标记已读） */
function goDetail(item: NotificationItem) {
  router.push(`/message/${item.id}`)
}

/** 查看通知历史 → 消息列表页 */
function goHistory() {
  router.push("/message")
}
</script>

<template>
  <div class="notify">
    <el-popover placement="bottom" :width="popoverWidth" trigger="click" @show="handleOpen">
      <template #reference>
        <el-badge :value="badge" :max="99" :hidden="badge === 0">
          <el-tooltip effect="dark" content="消息中心" placement="bottom">
            <el-icon :size="20">
              <Bell />
            </el-icon>
          </el-tooltip>
        </el-badge>
      </template>
      <template #default>
        <div class="notify-title">
          消息
        </div>
        <el-scrollbar v-loading="loading" height="360px">
          <div v-if="!list.length" class="notify-empty">
            <el-empty :image-size="60" description="暂无消息" />
          </div>
          <div
            v-for="item in list"
            :key="item.id"
            class="notify-item"
            :class="item.type"
            @click="goDetail(item)"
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
        <div class="notify-history">
          <el-button link @click="goHistory">
            查看通知历史
          </el-button>
        </div>
      </template>
    </el-popover>
  </div>
</template>

<style lang="scss" scoped>
.notify-title {
  font-size: 14px;
  font-weight: 600;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color);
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
</style>
