<script lang="ts" setup>
import type { AiChatItem, AiChatMessageItem, AiChatMessageKind, AiChatMessageRole, AiChatStatus } from "@@/apis/ai/type"
import { closeAiChatApi, listAiChatMessagesApi } from "@@/apis/ai"
import { formatDateTime } from "@@/utils/datetime"
import { getToken } from "@@/utils/local-storage"
import MarkdownContent from "./MarkdownContent.vue"

/**
 * 需求分析聊天窗口
 * - 入口：首页「进度与对话」页签，选中会话后展示
 * - 数据：GET /v1/ai-chats/{id}/messages 补历史；WS /v1/ws/ai-chat/{id}?token= 双向收发
 * - 帧处理：message/question/summary 落消息；typing 显示输入中；peer_joined/peer_offline 切换等待接入；
 *   error 4002/4003/4004 终止重连并提示（4004 = 被新窗口顶替）
 * - 断线重连：退避重连，连上后按 after_id 增量补拉并按 id/内容签名去重
 * - 失败态：历史加载失败可重试；连接断开显示重连提示；发送失败的消息可重试或删除
 * - closed 会话只读：只看历史不可发送；关闭按钮对 open 会话展示，非创建者由后端 403 兜底
 */

const props = defineProps<{
  /** 当前会话（父组件只在选中后渲染本组件） */
  chat: AiChatItem
}>()

const emit = defineEmits<{
  /** 有新消息或发送动作，父组件据此静默刷新会话列表 */
  activity: []
  /** 会话状态变化（关闭成功/服务端通知关闭） */
  chatUpdated: [chatId: number, status: AiChatStatus]
}>()

/** WS 帧结构（服务端错误帧带 code/message，持久化帧可能带 id） */
interface ChatFrame {
  id?: number
  type: string
  role?: AiChatMessageRole
  kind?: AiChatMessageKind
  content?: string
  options?: string[]
  created_at?: string
  code?: number
  message?: string
}

/** 本地待确认消息（WS 发出后等待服务端回显） */
interface PendingMessage {
  tempId: number
  content: string
  status: "sending" | "failed"
}

type ConnectionState = "idle" | "connecting" | "open" | "closed" | "error"

const MAX_RECONNECT_DELAY = 20000

const status = ref<AiChatStatus>(props.chat.status)
const messages = ref<AiChatMessageItem[]>([])
const pending = ref<PendingMessage[]>([])
const answeredQuestions = ref<number[]>([])
const loading = ref(false)
const failed = ref(false)
const draft = ref("")
const connection = ref<ConnectionState>("idle")
const connectError = ref("")
const peerOnline = ref(false)
const waiting = ref(false)
const typing = ref(false)
const closing = ref(false)

const listRef = ref<HTMLElement | null>(null)

let socket: WebSocket | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let heartbeatTimer: ReturnType<typeof setInterval> | null = null
let typingTimer: ReturnType<typeof setTimeout> | null = null
let activityTimer: ReturnType<typeof setTimeout> | null = null
let reconnectAttempts = 0
let manualClosed = false
let terminalError = false
let activeChatId: number | null = null
let localSeq = 0
let pendingSeq = 0

/** 待确认消息的发送超时定时器（超时未回显则标记失败） */
const pendingTimers = new Map<number, ReturnType<typeof setTimeout>>()

// #region 展示辅助
function roleLabel(role: AiChatMessageRole) {
  return role === "user" ? "我" : "AI"
}

function timeText(value?: string) {
  return value ? formatDateTime(value, "MM-DD HH:mm") : ""
}

function questionOptions(message: AiChatMessageItem) {
  return message.options || []
}

const closed = computed(() => status.value === "closed")
// #endregion

// #region 滚动与输入
function scrollToBottom() {
  nextTick(() => {
    const el = listRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function showTyping() {
  typing.value = true
  if (typingTimer) clearTimeout(typingTimer)
  typingTimer = setTimeout(() => {
    typing.value = false
    typingTimer = null
  }, 4000)
}

function clearTyping() {
  typing.value = false
  if (typingTimer) {
    clearTimeout(typingTimer)
    typingTimer = null
  }
}

/** 会话列表只在消息变化后做一次合并刷新，避免每条帧都请求 */
function emitActivity() {
  if (activityTimer) return
  activityTimer = setTimeout(() => {
    activityTimer = null
    emit("activity")
  }, 500)
}
// #endregion

// #region 消息合并
function signatureOf(message: AiChatMessageItem) {
  return `${message.role}|${message.kind}|${message.content}|${message.created_at || ""}`
}

/** 按 id（有则用）与内容签名双重去重，避免 WS 回显 / REST 补拉重复 */
function mergeMessages(rows: AiChatMessageItem[]) {
  const seenIds = new Set(messages.value.filter(item => item.id > 0).map(item => item.id))
  const seenSignatures = new Set(messages.value.map(signatureOf))
  let changed = false
  for (const row of rows) {
    if (row.id > 0 && seenIds.has(row.id)) continue
    const signature = signatureOf(row)
    if (seenSignatures.has(signature)) continue
    messages.value.push(row)
    seenIds.add(row.id)
    seenSignatures.add(signature)
    changed = true
  }
  if (changed) scrollToBottom()
}

/** 增量补拉能拿到的最大消息 id */
function maxMessageId() {
  return messages.value.reduce((max, item) => (item.id > max ? item.id : max), 0)
}

/** WS 帧转消息；kind 缺失时用 type 推断（契约的服务端帧只保证 type）；缺少 id 时用本地负数占位 */
function frameToMessage(frame: ChatFrame): AiChatMessageItem {
  localSeq -= 1
  const rawKind = frame.kind || frame.type
  return {
    id: typeof frame.id === "number" && frame.id > 0 ? frame.id : localSeq,
    role: frame.role === "ai" ? "ai" : "user",
    kind: rawKind === "question" || rawKind === "summary" ? rawKind : "message",
    content: frame.content || "",
    options: Array.isArray(frame.options) ? frame.options : [],
    created_at: frame.created_at || new Date().toISOString()
  }
}

/** 服务端回显用户消息后，移除对应「发送中」气泡 */
function acknowledgePending(content: string) {
  const index = pending.value.findIndex(item => item.status === "sending" && item.content === content)
  if (index === -1) return
  const [removed] = pending.value.splice(index, 1)
  const timer = pendingTimers.get(removed.tempId)
  if (timer) {
    clearTimeout(timer)
    pendingTimers.delete(removed.tempId)
  }
}
// #endregion

// #region 历史消息
async function loadMessages() {
  const chatId = props.chat.id
  loading.value = true
  failed.value = false
  try {
    const rows = await listAiChatMessagesApi(chatId)
    if (activeChatId !== chatId) return
    messages.value = [...rows]
    scrollToBottom()
  } catch {
    // 拦截器已统一提示；这里只记录失败态
    if (activeChatId === chatId) {
      messages.value = []
      failed.value = true
    }
  } finally {
    if (activeChatId === chatId) loading.value = false
  }
}

/** 重连成功后按 after_id 补拉断线期间的消息 */
async function supplementMessages() {
  const chatId = props.chat.id
  const afterId = maxMessageId()
  try {
    const rows = await listAiChatMessagesApi(chatId, afterId > 0 ? { after_id: afterId } : undefined)
    if (activeChatId !== chatId) return
    mergeMessages(rows)
  } catch {
    // 补拉失败不打断实时连接；下一次重连会再次补拉
  }
}
// #endregion

// #region WebSocket
function buildWsUrl(chatId: number) {
  const base = import.meta.env.VITE_USE_MOCK === "true"
    ? "http://127.0.0.1:8001"
    : import.meta.env.VITE_BASE_URL || window.location.origin
  const wsBase = base.replace(/^http/, "ws").replace(/\/+$/, "")
  return `${wsBase}/v1/ws/ai-chat/${chatId}?token=${encodeURIComponent(getToken() || "")}`
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
}

function startHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer)
  heartbeatTimer = setInterval(() => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "ping" }))
    }
  }, 25000)
}

function clearHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

/** 主动断开：先摘掉回调，避免关闭事件触发重连 */
function closeSocket() {
  manualClosed = true
  clearReconnectTimer()
  clearHeartbeat()
  if (socket) {
    socket.onopen = null
    socket.onmessage = null
    socket.onerror = null
    socket.onclose = null
    try {
      socket.close()
    } catch {
      // 已关闭的连接重复 close 会抛，忽略
    }
    socket = null
  }
  connection.value = "idle"
}

function scheduleReconnect() {
  if (reconnectTimer) return
  const delay = Math.min(1000 * 2 ** reconnectAttempts, MAX_RECONNECT_DELAY)
  reconnectAttempts += 1
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    connectSocket()
  }, delay)
}

function connectSocket() {
  if (closed.value || activeChatId === null) return
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return
  clearReconnectTimer()
  manualClosed = false
  connection.value = "connecting"
  const ws = new WebSocket(buildWsUrl(props.chat.id))
  socket = ws
  ws.onopen = () => {
    if (socket !== ws) return
    connection.value = "open"
    reconnectAttempts = 0
    startHeartbeat()
    // 初次连接与重连都补拉一次，覆盖 REST 与 WS 之间的时间窗
    supplementMessages()
  }
  ws.onmessage = (event: MessageEvent) => {
    if (typeof event.data === "string") handleFrame(event.data)
  }
  ws.onerror = () => {
    // 浏览器不暴露原因，统一由 onclose 处理重连
  }
  ws.onclose = () => {
    if (socket !== ws) return
    socket = null
    clearHeartbeat()
    if (manualClosed || terminalError || closed.value) return
    connection.value = "closed"
    scheduleReconnect()
  }
}

function manualReconnect() {
  terminalError = false
  connectError.value = ""
  reconnectAttempts = 0
  clearReconnectTimer()
  connectSocket()
}

function handleFrame(raw: string) {
  let frame: ChatFrame
  try {
    frame = JSON.parse(raw) as ChatFrame
  } catch {
    return
  }
  // 兼容只带 kind 不带 type 的持久化帧（mock 回显即此形态），按 kind 归入内容帧
  const frameType = frame.type || frame.kind || ""
  switch (frameType) {
    case "message":
    case "question":
    case "summary":
      handleContentFrame(frame)
      break
    case "typing":
      showTyping()
      break
    case "pong":
      break
    case "peer_joined":
      peerOnline.value = true
      waiting.value = false
      break
    case "peer_offline":
      peerOnline.value = false
      waiting.value = !closed.value
      break
    case "error":
      handleErrorFrame(frame)
      break
    case "close":
      applyClosed()
      break
    default:
      break
  }
}

function handleContentFrame(frame: ChatFrame) {
  clearTyping()
  if (frame.role === "ai") {
    peerOnline.value = true
    waiting.value = false
  }
  if (frame.role === "user" && frame.kind !== "question" && frame.kind !== "summary") {
    acknowledgePending(frame.content || "")
  }
  const message = frameToMessage(frame)
  mergeMessages([message])
  emitActivity()
}

/** 错误帧：4002 认证失败、4003 会话已关闭、4004 被新窗口顶替，均终止重连 */
function handleErrorFrame(frame: ChatFrame) {
  const code = Number(frame.code)
  if (code === 4002) {
    terminalError = true
    connectError.value = frame.message || "连接认证失败，请重新登录后再试"
  } else if (code === 4003) {
    terminalError = true
    connectError.value = frame.message || "会话已关闭"
    applyClosed()
  } else if (code === 4004) {
    terminalError = true
    connectError.value = "会话已在其他窗口打开，本窗口已断开。请关闭其他窗口后重新进入该会话。"
  } else {
    ElMessage.error(frame.message || "聊天连接异常")
    return
  }
  closeSocket()
  if (code !== 4003) connection.value = "error"
}

function applyClosed() {
  if (closed.value) return
  status.value = "closed"
  waiting.value = false
  clearTyping()
  closeSocket()
  emit("chatUpdated", props.chat.id, "closed")
}
// #endregion

// #region 发送与关闭
function setPendingTimeout(pendingId: number) {
  const timer = setTimeout(() => {
    const item = pending.value.find(row => row.tempId === pendingId)
    if (item) item.status = "failed"
    pendingTimers.delete(pendingId)
  }, 10000)
  pendingTimers.set(pendingId, timer)
}

function send(content: string) {
  const text = content.trim()
  if (!text || closed.value) return false
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    ElMessage.warning("聊天连接未建立，请等待重连后再发送")
    return false
  }
  pendingSeq += 1
  const item: PendingMessage = { tempId: pendingSeq, content: text, status: "sending" }
  pending.value.push(item)
  socket.send(JSON.stringify({ type: "message", content: text }))
  setPendingTimeout(item.tempId)
  scrollToBottom()
  return true
}

function handleSend() {
  if (send(draft.value)) draft.value = ""
}

function sendOption(message: AiChatMessageItem, option: string) {
  if (closed.value) return
  if (send(option) && !answeredQuestions.value.includes(message.id)) {
    answeredQuestions.value.push(message.id)
  }
}

function retryPending(item: PendingMessage) {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    ElMessage.warning("聊天连接未建立，请等待重连后再重试")
    return
  }
  item.status = "sending"
  const timer = pendingTimers.get(item.tempId)
  if (timer) clearTimeout(timer)
  socket.send(JSON.stringify({ type: "message", content: item.content }))
  setPendingTimeout(item.tempId)
}

function removePending(item: PendingMessage) {
  const index = pending.value.findIndex(row => row.tempId === item.tempId)
  if (index !== -1) pending.value.splice(index, 1)
  const timer = pendingTimers.get(item.tempId)
  if (timer) {
    clearTimeout(timer)
    pendingTimers.delete(item.tempId)
  }
}

async function handleClose() {
  if (closed.value) return
  try {
    await ElMessageBox.confirm(
      "关闭后会话变为只读，AI 将退出该会话；继续需求需新建会话。确定关闭？",
      "关闭会话",
      { type: "warning", confirmButtonText: "关闭会话", cancelButtonText: "取消" }
    )
  } catch {
    return
  }
  closing.value = true
  try {
    await closeAiChatApi(props.chat.id)
    applyClosed()
    ElMessage.success("会话已关闭")
  } catch {
    // 非创建者会收到 403，拦截器已提示；保持会话状态不变
  } finally {
    closing.value = false
  }
}
// #endregion

// #region 生命周期
function resetForChat() {
  closeSocket()
  clearTyping()
  clearReconnectTimer()
  if (activityTimer) {
    clearTimeout(activityTimer)
    activityTimer = null
  }
  pendingTimers.forEach(timer => clearTimeout(timer))
  pendingTimers.clear()
  messages.value = []
  pending.value = []
  answeredQuestions.value = []
  draft.value = ""
  loading.value = false
  failed.value = false
  peerOnline.value = false
  waiting.value = false
  connectError.value = ""
  terminalError = false
  reconnectAttempts = 0
}

watch(() => props.chat.id, (chatId) => {
  resetForChat()
  activeChatId = chatId
  status.value = props.chat.status
  waiting.value = props.chat.status === "open"
  loadMessages()
  if (props.chat.status === "open") connectSocket()
}, { immediate: true })

// 父组件刷新列表时可能把会话更新为 closed（例如其他窗口已关闭）
watch(() => props.chat.status, (value) => {
  if (value === "closed" && !closed.value) applyClosed()
})

watch([() => messages.value.length, () => pending.value.length, typing], () => {
  scrollToBottom()
})

onBeforeUnmount(() => {
  activeChatId = null
  closeSocket()
  clearTyping()
  clearReconnectTimer()
  if (activityTimer) {
    clearTimeout(activityTimer)
    activityTimer = null
  }
  pendingTimers.forEach(timer => clearTimeout(timer))
  pendingTimers.clear()
})
// #endregion
</script>

<template>
  <el-card shadow="never" class="chat-window">
    <template #header>
      <div class="head">
        <div class="head-main">
          <span class="title" :title="chat.title">{{ chat.title || `会话 #${chat.id}` }}</span>
          <el-tag size="small" type="info" :title="chat.project">
            {{ chat.project }}
          </el-tag>
          <el-tag size="small" :type="closed ? 'info' : 'success'">
            {{ closed ? "已关闭" : "进行中" }}
          </el-tag>
          <el-tag v-if="!closed" size="small" :type="peerOnline ? 'success' : 'warning'" effect="plain">
            {{ peerOnline ? "AI 在线" : "AI 未接入" }}
          </el-tag>
        </div>
        <el-button
          v-if="!closed"
          size="small"
          type="danger"
          plain
          :loading="closing"
          title="仅会话创建者可关闭，非创建者操作会被后端拒绝"
          @click="handleClose"
        >
          关闭会话
        </el-button>
      </div>
    </template>

    <!-- 状态条：只读 / 连接异常 / 重连中 / 等待 AI 接入 -->
    <div v-if="closed" class="banner banner-info">
      会话已关闭，仅可查看历史记录；继续需求请新建会话。
    </div>
    <div v-if="connectError" class="banner banner-error">
      {{ connectError }}
    </div>
    <div v-else-if="!closed && connection !== 'open'" class="banner banner-warning">
      <span>{{ connection === "connecting" ? "正在连接聊天服务…" : "聊天服务已断开，正在自动重连…" }}</span>
      <el-button v-if="connection === 'closed' || connection === 'error'" size="small" text type="primary" @click="manualReconnect">
        立即重连
      </el-button>
    </div>
    <div v-if="!closed && !connectError && waiting" class="banner banner-info">
      等待 AI 接入：消息已发出，AI 上线后会按队列处理。
    </div>

    <div ref="listRef" class="messages">
      <el-skeleton v-if="loading" :rows="6" animated />

      <div v-else-if="failed" class="state">
        <span class="state-text">聊天记录加载失败</span>
        <el-button size="small" type="primary" @click="loadMessages">
          重试
        </el-button>
      </div>

      <el-empty v-else-if="!messages.length && !pending.length" :image-size="56" description="暂无消息，输入需求开始对话" />

      <div
        v-for="message in messages"
        :key="message.id"
        class="message"
        :class="message.role === 'user' ? 'from-user' : 'from-ai'"
      >
        <div class="avatar">
          {{ message.role === "user" ? "我" : "AI" }}
        </div>
        <div class="bubble-wrap">
          <div class="bubble" :class="{ 'bubble-summary': message.kind === 'summary' }">
            <div v-if="message.kind === 'summary'" class="kind-label">
              阶段结论
            </div>
            <div v-else-if="message.kind === 'question'" class="kind-label">
              澄清问题
            </div>
            <MarkdownContent :content="message.content" />
            <div v-if="message.kind === 'question' && questionOptions(message).length" class="options">
              <el-button
                v-for="option in questionOptions(message)"
                :key="option"
                size="small"
                :disabled="closed || answeredQuestions.includes(message.id)"
                @click="sendOption(message, option)"
              >
                {{ option }}
              </el-button>
            </div>
          </div>
          <div class="meta">
            {{ roleLabel(message.role) }} · {{ timeText(message.created_at) }}
          </div>
        </div>
      </div>

      <!-- 待确认消息：发送中或失败 -->
      <div v-for="item in pending" :key="item.tempId" class="message from-user">
        <div class="avatar">
          我
        </div>
        <div class="bubble-wrap">
          <div class="bubble bubble-pending">
            <MarkdownContent :content="item.content" />
          </div>
          <div class="meta pending-meta">
            <span v-if="item.status === 'sending'">发送中…</span>
            <template v-else>
              <span class="failed-text">发送失败</span>
              <el-button size="small" text type="primary" @click="retryPending(item)">
                重试
              </el-button>
              <el-button size="small" text @click="removePending(item)">
                删除
              </el-button>
            </template>
          </div>
        </div>
      </div>

      <div v-if="typing" class="message from-ai">
        <div class="avatar">
          AI
        </div>
        <div class="typing">
          AI 正在输入…
        </div>
      </div>
    </div>

    <div class="composer">
      <template v-if="closed">
        <el-input disabled placeholder="会话已关闭，无法继续发送" />
      </template>
      <template v-else>
        <el-input
          v-model="draft"
          type="textarea"
          :autosize="{ minRows: 2, maxRows: 6 }"
          placeholder="输入需求或回复，Enter 发送，Shift + Enter 换行"
          @keydown.enter.exact.prevent="handleSend"
        />
        <el-button type="primary" :disabled="!draft.trim()" @click="handleSend">
          发送
        </el-button>
      </template>
    </div>
  </el-card>
</template>

<style lang="scss" scoped>
.chat-window {
  display: flex;
  flex-direction: column;
  height: 100%;
  :deep(.el-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    padding: 12px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    .head-main {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
      .title {
        overflow: hidden;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  }
  .banner {
    padding: 6px 10px;
    font-size: 12px;
    line-height: 1.5;
    border-radius: 6px;
  }
  .banner-info {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
  .banner-warning {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: var(--el-color-warning);
    background: var(--el-color-warning-light-9);
  }
  .banner-error {
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
  }
  .messages {
    flex: 1;
    min-height: 0;
    padding: 4px;
    overflow-y: auto;
  }
  .message {
    display: flex;
    gap: 8px;
    margin-bottom: 14px;
    &.from-user {
      flex-direction: row-reverse;
      .bubble-wrap {
        align-items: flex-end;
      }
      .bubble {
        color: #fff;
        background: var(--el-color-primary);
      }
    }
    .avatar {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
      background: var(--el-fill-color);
      border-radius: 50%;
    }
    .bubble-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-width: 76%;
    }
    .bubble {
      padding: 8px 12px;
      color: var(--el-text-color-primary);
      background: var(--el-fill-color-light);
      border-radius: 8px;
      &.bubble-summary {
        background: var(--el-color-success-light-9);
        border: 1px solid var(--el-color-success-light-5);
      }
      &.bubble-pending {
        opacity: 0.8;
      }
    }
    .kind-label {
      margin-bottom: 4px;
      font-size: 12px;
      font-weight: 600;
      opacity: 0.85;
    }
    .options {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .meta {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
    .pending-meta {
      display: flex;
      align-items: center;
      gap: 4px;
      .failed-text {
        color: var(--el-color-danger);
      }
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
  .typing {
    padding: 6px 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);
    border-radius: 8px;
  }
  .composer {
    display: flex;
    gap: 8px;
    align-items: flex-end;
    padding-top: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
    .el-textarea {
      flex: 1;
    }
  }
}
</style>
