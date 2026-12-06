import type { ProgressDetail, ProgressSkill, ProgressStage, ProgressStatus } from "@@/apis/ai/type"
import type { StatusSnapshot } from "@@/apis/monitor/type"
import type { SseEventName } from "@@/utils/event-stream"
import { EventStream } from "@@/utils/event-stream"

/** SSE 事件日志条目 */
export interface SseLogEntry {
  id: number
  type: SseEventName
  time: string
  data: any
}

/** progress 事件载荷（契约：project_id 为关联键，project_name 仅展示） */
export interface ProgressEventPayload {
  project_id: number
  project_name: string
  skill: ProgressSkill
  stage: ProgressStage
  status: ProgressStatus
  detail?: ProgressDetail | null
  created_at: string
}

/** 日志最大保留条数 */
const MAX_ENTRIES = 100

/** 系统消息通知里的告警摘要行数上限 */
const MAX_NOTICE_LINES = 4

/** 从告警数据里提取触发原因 */
function triggerText(data: any): string {
  const d = data || {}
  const snap = d.snapshot || {}
  const list = d.triggers || snap.triggers || []
  const parts = list.map((t: any) => (typeof t === "string" ? t : t.reason || t.message || t.type || JSON.stringify(t)))
  return parts.join("；") || "服务器指标异常"
}

/** 消息的一句话摘要（消息中心列表 / 右上角通知面板共用） */
export function messageBrief(entry: SseLogEntry): string {
  const d = entry.data || {}
  if (entry.type === "alert") {
    return d.analysis?.summary || `检测到突变：${triggerText(entry.data)}`
  }
  return d.message || (d.subscribers != null ? `当前订阅者 ${d.subscribers} 个` : entry.type)
}

/**
 * 全局 SSE 状态 store
 * - 登录成功（路由守卫 getInfo 通过）后建立连接，登出/Token 失效时断开
 * - 告警（alert）以「系统消息」通知弹窗提示，并进入消息中心（隐藏页面），不进实时状态页
 * - connected 事件只更新订阅者数，不产生消息（消息中心不展示「SSE 已连接」）
 * - progress 事件只保存载荷与版本号供进度卡片订阅，不写消息中心
 * - 实时页只读取本 store 的状态，不负责连接生命周期
 */
export const useSseStore = defineStore("sse", () => {
  /** 最近一次状态快照 */
  const status = ref<StatusSnapshot | null>(null)

  /** 最近一次状态推送时间 */
  const lastUpdate = ref("")

  /** SSE 是否已连接 */
  const connected = ref(false)

  /** 当前订阅者数 */
  const subscribers = ref(0)

  /** 系统消息列表（system 事件） */
  const entries = ref<SseLogEntry[]>([])

  /** 告警列表 */
  const alerts = ref<SseLogEntry[]>([])

  /** 未读消息数（进入消息中心后清零） */
  const unread = ref(0)

  /** 最近一次 progress 事件载荷（项目进度卡片用来判断刷新哪个项目） */
  const lastProgress = ref<ProgressEventPayload | null>(null)

  /** progress 事件版本号（每次收到递增，进度卡片 watch 它触发静默刷新） */
  const progressVersion = ref(0)

  let entrySeq = 0

  let stream: EventStream | null = null

  /** 全部消息（告警 + 系统消息，按 id 倒序 = 时间倒序） */
  const allMessages = computed<SseLogEntry[]>(() =>
    [...entries.value, ...alerts.value].sort((a, b) => b.id - a.id)
  )

  function push(list: SseLogEntry[], type: SseEventName, data: any) {
    list.unshift({
      id: ++entrySeq,
      type,
      time: data?.timestamp || new Date().toLocaleTimeString("zh-CN"),
      data
    })
    if (list.length > MAX_ENTRIES) list.length = MAX_ENTRIES
    unread.value++
  }

  /** 告警以「系统消息」通知的形式全局弹出 */
  function notifyAlert(data: any) {
    const d = data || {}
    const level = d.analysis?.health_level
    const summary = d.analysis?.summary
    const lines = [`触发原因：${triggerText(data)}`]
    if (summary) lines.push(`AI 分析：${summary}`)
    if (Array.isArray(d.analysis?.issues)) {
      d.analysis.issues.slice(0, MAX_NOTICE_LINES).forEach((it: any) => lines.push(`· ${it.message || it}`))
    }
    ElNotification({
      title: `服务器告警${level ? `（${level}）` : ""}`,
      message: h("div", { style: "line-height:1.7" }, lines.map(line => h("div", null, line))),
      type: "warning",
      duration: 12000,
      offset: 48
    })
  }

  function handleEvent(type: SseEventName, data: any) {
    switch (type) {
      case "status":
        if (data?.status) status.value = data.status
        lastUpdate.value = data?.timestamp || new Date().toLocaleTimeString("zh-CN")
        break
      case "heartbeat":
        subscribers.value = data?.subscribers ?? subscribers.value
        break
      case "connected":
        // 只同步订阅者数，不写入消息（消息中心不展示「SSE 已连接」）
        subscribers.value = data?.subscribers ?? subscribers.value
        break
      case "alert":
        notifyAlert(data)
        push(alerts.value, type, data)
        break
      case "system":
        push(entries.value, type, data)
        break
      case "progress":
        // 进度不写消息中心：只保存载荷并递增版本号，由进度卡片自行拉取摘要
        lastProgress.value = data ?? null
        progressVersion.value++
        break
    }
  }

  /** 建立连接（幂等：已连接则忽略） */
  function connect() {
    if (stream?.connected) return
    stream?.close()
    stream = new EventStream({
      onEvent: handleEvent,
      onStatusChange: (val) => {
        connected.value = val
      }
    })
    stream.connect()
  }

  /** 断开连接（登出 / Token 失效时调用） */
  function disconnect() {
    stream?.close()
    stream = null
    connected.value = false
  }

  /** 进入消息中心：清零未读数 */
  function markRead() {
    unread.value = 0
  }

  /** 清空全部消息 */
  function clearAll() {
    entries.value = []
    alerts.value = []
    unread.value = 0
  }

  return { status, lastUpdate, connected, subscribers, entries, alerts, unread, lastProgress, progressVersion, allMessages, connect, disconnect, markRead, clearAll }
})
