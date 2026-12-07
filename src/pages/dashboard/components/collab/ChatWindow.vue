<script lang="ts" setup>
import type { AiChatItem, AiChatMessageItem, AiChatMessageKind, AiChatMessageRole, AiChatStatus } from "@@/apis/ai/type"
import type { PlatformProjectDetailItem } from "@@/apis/platform/type"
import { closeAiChatApi, listAiChatMessagesApi } from "@@/apis/ai"
import { getPlatformProjectApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"
import { getToken } from "@@/utils/local-storage"
import { ArrowLeft } from "@element-plus/icons-vue"
import MarkdownContent from "./MarkdownContent.vue"

/**
 * 需求分析聊天窗口
 * - 入口：首页「进度与对话」页签，选中会话后展示
 * - 数据：GET /v1/ai-chats/{id}/messages 补历史；WS /v1/ws/ai-chat/{id}?token= 双向收发
 * - 帧处理：message/question/summary 落消息；typing 显示输入中；peer_joined/peer_offline 切换等待接入；
 *   error 4002/4003/4004 终止重连并提示（4004 = 被新窗口顶替）
 * - 断线重连：退避重连，连上后按 after_id 增量补拉并按 id/内容签名去重
 * - 发送：ws.send 成功即标记已发送，用 REST 历史对账移除待确认气泡（后端不回显发送方也不误判失败）；
 *   只有 send 抛错才标记失败并允许重试/删除
 * - 失败态：历史加载失败可重试且不隐藏已收到消息；连接断开显示重连提示
 * - closed 会话只读：只看历史不可发送；关闭按钮对 open 会话展示，非创建者由后端 403 兜底
 * - 成员只读（readonly prop）：隐藏输入框与发送按钮，标题栏显示只读标识并说明仅创建者可继续对话/关闭会话；
 *   WS 错误帧 4002（无权限）同样进入只读态，4003 进入已关闭态，4004 保持「被顶替、不自动重连」
 * - 移动端（<992px）：整屏固定面板（顶部避让导航栏、底部避让 TabBar 与安全区），标题栏提供返回列表；
 *   软键盘弹起时按 visualViewport 抬升面板并滚到最新消息；输入区固定在面板底部
 */

const props = defineProps<{
  /** 当前会话（父组件只在选中后渲染本组件） */
  chat: AiChatItem
  /** 成员只读（非创建者）：隐藏输入与发送按钮，仅可查看历史 */
  readonly?: boolean
}>()

const emit = defineEmits<{
  /** 有新消息或发送动作，父组件据此静默刷新会话列表 */
  activity: []
  /** 会话状态变化（关闭成功/服务端通知关闭） */
  chatUpdated: [chatId: number, status: AiChatStatus]
  /** 移动端返回会话列表（桌面端不展示该入口） */
  back: []
}>()

const { isMobile } = useDevice()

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

/** 本地待确认消息：sending=写入中，sent=已发出待对账，failed=仅 ws.send 抛错 */
interface PendingMessage {
  tempId: number
  content: string
  status: "sending" | "sent" | "failed"
  /** 发送前的最大消息 id，对账时用于排除历史中同内容的旧消息 */
  baseId: number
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
/** AI 未接入的具体原因（来自项目详情：盒子状态 / 角色启用情况，P0-02） */
const aiReason = ref("")
const typing = ref(false)
const closing = ref(false)
/** WS 4002（无权限）后进入只读态，禁止继续发送且不自动重连 */
const noPermission = ref(false)

const listRef = ref<HTMLElement | null>(null)

let socket: WebSocket | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let heartbeatTimer: ReturnType<typeof setInterval> | null = null
let typingTimer: ReturnType<typeof setTimeout> | null = null
let activityTimer: ReturnType<typeof setTimeout> | null = null
let reconcileTimer: ReturnType<typeof setTimeout> | null = null
let reconnectAttempts = 0
let manualClosed = false
let terminalError = false
let reconciling = false
let activeChatId: number | null = null
let localSeq = 0
let pendingSeq = 0

/** 发送成功后的对账延迟：给后端落库留出时间，同时合并多次发送只请求一次 */
const RECONCILE_DELAY = 800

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
/** 只读态：父组件判定为成员只读，或 WS 返回 4002 无权限 */
const readonlyMode = computed(() => props.readonly === true || noPermission.value)
/** 「AI 未接入」的具体原因文案 */
const aiReasonText = computed(() => aiReason.value || "AI 会话建立失败，正在重试")

/** 项目状态 → 中文说明 */
const PROJECT_STATUS_LABEL: Record<string, string> = {
  provisioning: "AI Box 正在创建",
  running: "AI Box 运行中",
  paused: "AI Box 已暂停",
  offline: "AI Box 未就绪（项目离线）",
  destroying: "AI Box 正在销毁",
  destroyed: "AI Box 已销毁",
  failed: "AI Box 异常"
}

const BOX_STATUS_LABEL: Record<string, string> = {
  creating: "AI Box 正在创建",
  starting: "AI Box 正在启动",
  stopped: "AI Box 已停止",
  stopping: "AI Box 正在停止",
  paused: "AI Box 已暂停",
  migrating: "AI Box 正在迁移",
  destroying: "AI Box 正在销毁",
  destroyed: "AI Box 已销毁",
  failed: "AI Box 异常",
  offline: "AI Box 离线"
}

/**
 * 拉取项目详情推导「AI 未接入」原因：
 * 盒子不在线 → AI Box 未就绪；需求分析角色未启用 → 角色未启用；其余按 chat.open 失败重试。
 * 失败时不弹全局错误（skipErrorMessage），退回通用提示，不影响聊天历史展示。
 */
async function loadAiReason(projectId: number) {
  aiReason.value = ""
  try {
    const detail: PlatformProjectDetailItem = await getPlatformProjectApi(projectId, { skipErrorMessage: true })
    if (activeChatId !== null && props.chat.project_id !== projectId) {
      return
    }
    const role = detail.roles?.find(item => item.key === "requirement_analyst")
    if (role && !role.enabled) {
      aiReason.value = "需求分析角色未启用，请联系项目 owner 在「角色」页签启用"
      return
    }
    const statusText = PROJECT_STATUS_LABEL[detail.status] ?? ""
    if (detail.status && detail.status !== "running") {
      aiReason.value = statusText || `项目状态异常（${detail.status}）`
      return
    }
    const boxText = BOX_STATUS_LABEL[detail.box_status] ?? ""
    const boxStatus = detail.box_status as string
    if (boxStatus && boxStatus !== "running" && boxStatus !== "none") {
      aiReason.value = boxText || `AI Box 状态异常（${boxStatus}）`
      return
    }
    aiReason.value = "AI 会话建立失败，正在重试"
  } catch {
    // 无权限或接口异常时退回通用原因，不打断聊天
    aiReason.value = ""
  }
}
// #endregion

// #region 滚动与输入
function scrollToBottom() {
  nextTick(() => {
    const el = listRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

/** 移动端软键盘遮挡高度（px）：iOS 不缩小布局视口，需要按 visualViewport 手动抬升面板 */
const keyboardOffset = ref(0)

/** 面板上的 CSS 变量，交给移动端样式用 max() 同时避让 TabBar 与软键盘 */
const keyboardStyle = computed(() => `--chat-keyboard-offset: ${keyboardOffset.value}px`)

function syncKeyboardOffset() {
  if (!isMobile.value) {
    keyboardOffset.value = 0
    return
  }
  const viewport = window.visualViewport
  if (!viewport) return
  const offset = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))
  if (offset === keyboardOffset.value) return
  keyboardOffset.value = offset
  // 键盘弹起后面板变矮，保持最新消息可见
  if (offset > 0) scrollToBottom()
}

function bindViewportEvents() {
  window.addEventListener("resize", syncKeyboardOffset)
  window.visualViewport?.addEventListener("resize", syncKeyboardOffset)
  window.visualViewport?.addEventListener("scroll", syncKeyboardOffset)
}

function unbindViewportEvents() {
  window.removeEventListener("resize", syncKeyboardOffset)
  window.visualViewport?.removeEventListener("resize", syncKeyboardOffset)
  window.visualViewport?.removeEventListener("scroll", syncKeyboardOffset)
  keyboardOffset.value = 0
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

/** 按 id（有则用）与内容签名双重去重，避免 WS 回显 / REST 补拉重复；正 id 按升序归位 */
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
  if (!changed) return
  // 历史后到时实时帧可能先入列，正 id 重新按升序排列；无 id 的本地帧保持原插入顺序排在末尾
  messages.value.sort((a, b) => {
    if (a.id <= 0 && b.id <= 0) return 0
    if (a.id <= 0) return 1
    if (b.id <= 0) return -1
    return a.id - b.id
  })
  scrollToBottom()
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

/** 收到 role=user 回显时移除对应待确认气泡（sending/sent 都算未对账完成） */
function acknowledgePending(content: string) {
  const index = pending.value.findIndex(item => item.status !== "failed" && item.content === content)
  if (index === -1) return
  pending.value.splice(index, 1)
}
// #endregion

// #region 历史消息
/** 历史加载：与实时消息去重合并（不覆盖），失败只置 failed 提示，保留已收到的帧 */
async function loadMessages() {
  const chatId = props.chat.id
  loading.value = true
  failed.value = false
  try {
    const rows = await listAiChatMessagesApi(chatId)
    if (activeChatId !== chatId) return
    mergeMessages(rows)
  } catch {
    // 拦截器已统一提示；失败提示与已收到消息并存，不隐藏实时帧
    if (activeChatId === chatId) failed.value = true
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
    reconcilePendingWithRows(rows)
  } catch {
    // 补拉失败不打断实时连接；下一次重连会再次补拉
  }
}

/** 已发送待对账消息中最小的发送前 id（对账起点，避免漏掉自己的消息） */
function oldestPendingBaseId() {
  const ids = pending.value.filter(item => item.status === "sent").map(item => item.baseId)
  return ids.length ? Math.min(...ids) : 0
}

/** 合并短延迟内的多次发送/重连，只做一次 REST 对账 */
function scheduleReconcile() {
  if (reconcileTimer) return
  reconcileTimer = setTimeout(() => {
    reconcileTimer = null
    reconcilePending()
  }, RECONCILE_DELAY)
}

/** 用 REST 历史对账已发送消息：后端不回显发送方时也能移除待确认气泡 */
async function reconcilePending() {
  if (!pending.value.some(item => item.status === "sent")) return
  if (reconciling) {
    scheduleReconcile()
    return
  }
  const chatId = props.chat.id
  const afterId = Math.min(maxMessageId(), oldestPendingBaseId())
  reconciling = true
  try {
    const rows = await listAiChatMessagesApi(chatId, afterId > 0 ? { after_id: afterId } : undefined)
    if (activeChatId !== chatId) return
    mergeMessages(rows)
    reconcilePendingWithRows(rows)
  } catch {
    // 对账失败保持「已发送，等待同步」，下次发送/重连再对账，不误判失败
  } finally {
    reconciling = false
  }
}

/** 历史中存在 id 大于发送前基线且内容相同的用户消息，说明已落库 */
function reconcilePendingWithRows(rows: AiChatMessageItem[]) {
  for (const item of [...pending.value]) {
    if (item.status !== "sent") continue
    const persisted = rows.some(row =>
      row.role === "user"
      && row.content === item.content
      && (row.id <= 0 || row.id > item.baseId)
    )
    if (persisted) removePending(item)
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
    // 重连后把断线前「已发送」的消息与历史对账
    if (pending.value.some(item => item.status === "sent")) scheduleReconcile()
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

/** 错误帧：4002 无权限（进入只读态）、4003 会话已关闭、4004 被新窗口顶替，均终止重连 */
function handleErrorFrame(frame: ChatFrame) {
  const code = Number(frame.code)
  if (code === 4002) {
    terminalError = true
    noPermission.value = true
    connectError.value = frame.message || "无权限操作该会话，仅可查看历史记录"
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
/** 真正写 WS：成功标记 sent 并安排 REST 对账；只有 send 抛错才标记 failed */
function deliverPending(item: PendingMessage) {
  try {
    socket!.send(JSON.stringify({ type: "message", content: item.content }))
    item.status = "sent"
    scheduleReconcile()
  } catch {
    item.status = "failed"
  }
  scrollToBottom()
}

function send(content: string) {
  const text = content.trim()
  if (!text || closed.value || readonlyMode.value) return false
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    ElMessage.warning("聊天连接未建立，请等待重连后再发送")
    return false
  }
  pendingSeq += 1
  const item: PendingMessage = {
    tempId: pendingSeq,
    content: text,
    status: "sending",
    baseId: maxMessageId()
  }
  pending.value.push(item)
  deliverPending(item)
  return true
}

function handleSend() {
  if (send(draft.value)) draft.value = ""
}

function sendOption(message: AiChatMessageItem, option: string) {
  if (closed.value || readonlyMode.value) return
  if (send(option) && !answeredQuestions.value.includes(message.id)) {
    answeredQuestions.value.push(message.id)
  }
}

/** 仅失败消息允许重试；成功发送过的不重复发，避免后端收到重复内容 */
function retryPending(item: PendingMessage) {
  if (item.status !== "failed" || readonlyMode.value) return
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    ElMessage.warning("聊天连接未建立，请等待重连后再重试")
    return
  }
  item.status = "sending"
  item.baseId = maxMessageId()
  deliverPending(item)
}

function removePending(item: PendingMessage) {
  const index = pending.value.findIndex(row => row.tempId === item.tempId)
  if (index !== -1) pending.value.splice(index, 1)
}

async function handleClose() {
  if (closed.value || readonlyMode.value) return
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
  if (reconcileTimer) {
    clearTimeout(reconcileTimer)
    reconcileTimer = null
  }
  reconciling = false
  messages.value = []
  pending.value = []
  answeredQuestions.value = []
  draft.value = ""
  loading.value = false
  failed.value = false
  peerOnline.value = false
  waiting.value = false
  connectError.value = ""
  noPermission.value = false
  aiReason.value = ""
  terminalError = false
  reconnectAttempts = 0
}

watch(() => props.chat.id, (chatId) => {
  resetForChat()
  activeChatId = chatId
  status.value = props.chat.status
  waiting.value = props.chat.status === "open"
  loadMessages()
  if (props.chat.status === "open") {
    loadAiReason(props.chat.project_id)
    connectSocket()
  }
}, { immediate: true })

// 父组件刷新列表时可能把会话更新为 closed（例如其他窗口已关闭）
watch(() => props.chat.status, (value) => {
  if (value === "closed" && !closed.value) applyClosed()
})

// 切回桌面端时清掉软键盘偏移，避免遗留 fixed 面板位置
watch(isMobile, (mobile) => {
  if (!mobile) keyboardOffset.value = 0
})

watch([() => messages.value.length, () => pending.value.length, typing], () => {
  scrollToBottom()
})

onMounted(bindViewportEvents)

onBeforeUnmount(() => {
  activeChatId = null
  unbindViewportEvents()
  closeSocket()
  clearTyping()
  clearReconnectTimer()
  if (activityTimer) {
    clearTimeout(activityTimer)
    activityTimer = null
  }
  if (reconcileTimer) {
    clearTimeout(reconcileTimer)
    reconcileTimer = null
  }
})
// #endregion
</script>

<template>
  <el-card shadow="never" class="chat-window" :style="keyboardStyle">
    <template #header>
      <div class="head">
        <div class="head-main">
          <button
            v-if="isMobile"
            type="button"
            class="head-back"
            aria-label="返回会话列表"
            @click="emit('back')"
          >
            <el-icon :size="16">
              <ArrowLeft />
            </el-icon>
            <span>会话列表</span>
          </button>
          <span class="title" :title="chat.title">{{ chat.title || `会话 #${chat.id}` }}</span>
          <el-tag size="small" type="info" :title="chat.project_name || `项目 #${chat.project_id}`">
            {{ chat.project_name || `项目 #${chat.project_id}` }}
          </el-tag>
          <el-tag size="small" :type="closed ? 'info' : 'success'">
            {{ closed ? "已关闭" : "进行中" }}
          </el-tag>
          <el-tag v-if="readonlyMode && !closed" size="small" type="warning" effect="plain" title="非会话创建者仅可查看历史记录">
            只读
          </el-tag>
          <el-tag v-if="!closed" size="small" :type="peerOnline ? 'success' : 'warning'" effect="plain" :title="peerOnline ? 'AI 服务已接入' : aiReasonText">
            {{ peerOnline ? "AI 在线" : "AI 未接入" }}
          </el-tag>
        </div>
        <el-button
          v-if="!closed && !readonlyMode"
          size="small"
          type="danger"
          plain
          :loading="closing"
          title="仅会话创建者可关闭"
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
    <div v-if="readonlyMode && !closed && !connectError" class="banner banner-info">
      成员只读：仅会话创建者可继续对话与关闭会话，你仍可查看实时进度与历史消息。
    </div>
    <div v-if="connectError" class="banner banner-error">
      {{ connectError }}
    </div>
    <div v-else-if="!closed && connection !== 'open'" class="banner banner-warning">
      <span>{{ connection === "connecting" ? "正在连接聊天服务…" : "聊天服务已断开，正在自动重连…" }}</span>
      <el-button v-if="!noPermission && (connection === 'closed' || connection === 'error')" size="small" text type="primary" @click="manualReconnect">
        立即重连
      </el-button>
    </div>
    <div v-if="!closed && !connectError && waiting" class="banner banner-info">
      <span>等待 AI 接入：{{ aiReasonText }}。消息已发出，AI 上线后会按队列处理。</span>
      <!-- 移动端面板空间紧张，明确给出「对方离线」文案，避免只看标题栏小标签 -->
      <span v-if="isMobile && !peerOnline" class="banner-sub">对方离线，重新上线后自动继续。</span>
    </div>

    <div ref="listRef" class="messages">
      <div v-if="loading" class="loading-hint">
        正在加载聊天记录…
      </div>

      <!-- 无任何消息时失败才占整块；有消息/待确认消息时失败提示与内容并存 -->
      <div v-if="failed && !messages.length && !pending.length" class="state">
        <span class="state-text">聊天记录加载失败</span>
        <el-button size="small" type="primary" @click="loadMessages">
          重试
        </el-button>
      </div>
      <div v-else-if="failed" class="state state-inline">
        <span class="state-text">聊天记录加载失败</span>
        <el-button size="small" text type="primary" @click="loadMessages">
          重试
        </el-button>
      </div>

      <el-empty v-if="!loading && !failed && !messages.length && !pending.length" :image-size="56" :description="readonlyMode ? '暂无消息' : '暂无消息，输入需求开始对话'" />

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
                :disabled="closed || readonlyMode || answeredQuestions.includes(message.id)"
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

      <!-- 待确认消息：发送中 / 已发送待同步 / 发送抛错失败 -->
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
            <span v-else-if="item.status === 'sent'" class="sent-text">已发送，等待同步</span>
            <template v-else>
              <span class="failed-text">发送失败</span>
              <el-button size="small" text type="primary" :disabled="readonlyMode" @click="retryPending(item)">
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
      <template v-if="readonlyMode && !closed">
        <div class="readonly-hint">
          成员只读：仅会话创建者可继续发言。
        </div>
      </template>
      <template v-else-if="closed">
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
    // 移动端返回列表入口（桌面端不渲染）
    .head-back {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      gap: 2px;
      min-height: 32px;
      padding: 0 4px;
      font-family: inherit;
      font-size: 13px;
      line-height: 1;
      color: var(--el-color-primary);
      cursor: pointer;
      background: transparent;
      border: none;
      outline: none;
      -webkit-tap-highlight-color: transparent;
    }
  }
  .banner {
    padding: 6px 10px;
    font-size: 12px;
    line-height: 1.5;
    border-radius: 6px;
  }
  .banner-sub {
    display: block;
    margin-top: 2px;
    opacity: 0.85;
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
  .loading-hint {
    padding: 2px 4px 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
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
      .sent-text {
        color: var(--el-text-color-secondary);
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
  .state-inline {
    flex-direction: row;
    justify-content: center;
    padding: 8px 0;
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
    .readonly-hint {
      flex: 1;
      padding: 8px 10px;
      font-size: 12px;
      line-height: 1.5;
      color: var(--el-text-color-secondary);
      background: var(--el-fill-color-lighter);
      border-radius: 6px;
    }
  }
}

/* 移动端：整屏面板，标题栏带返回、气泡最大 85%、输入区贴在面板底部（桌面端样式不受影响） */
@media (max-width: 991px) {
  .chat-window {
    position: fixed;
    // 顶部避让固定导航栏与刘海；底部同时避让 TabBar + 安全区与软键盘，两者取最大值
    top: calc(var(--v3-navigationbar-height) + env(safe-area-inset-top));
    right: 0;
    bottom: max(calc(var(--v3-tabbar-height, 50px) + env(safe-area-inset-bottom)), var(--chat-keyboard-offset, 0px));
    left: 0;
    z-index: 900;
    height: auto;
    border: none;
    border-radius: 0;
    box-shadow: none;
    :deep(.el-card__header) {
      padding: 6px 10px;
    }
    :deep(.el-card__body) {
      gap: 6px;
      // 底部间距交给 composer，避免安全区被重复计算
      padding: 8px 10px 0;
    }
    .head {
      align-items: flex-start;
      > .el-button {
        flex-shrink: 0;
      }
      .head-main .title {
        max-width: 100%;
        font-size: 14px;
      }
    }
    .messages {
      padding: 2px;
    }
    .message {
      gap: 6px;
      margin-bottom: 10px;
      .avatar {
        width: 26px;
        height: 26px;
        font-size: 11px;
      }
      // 气泡最大宽度 85%
      .bubble-wrap {
        min-width: 0;
        max-width: 85%;
      }
      // question 选项按钮全宽纵向排列，触摸高度 ≥44px
      .options {
        flex-direction: column;
        align-items: stretch;
        .el-button {
          width: 100%;
          min-height: 44px;
          margin-left: 0;
        }
      }
    }
    // 输入区贴底：文本框全宽，发送按钮独立成行全宽
    .composer {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding: 8px 0;
      .el-button {
        width: 100%;
        min-height: 44px;
        margin-left: 0;
      }
    }
  }
}
</style>
