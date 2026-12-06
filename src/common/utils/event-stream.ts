import { getToken } from "@@/utils/local-storage"

/**
 * SSE 事件流封装
 * - EventSource 无法设置 Authorization 头，按后端约定使用 `?token=` 携带 JWT
 * - 事件类型与后端约定：connected / status / heartbeat / alert / system / progress
 * - 断线自动重连（EventSource 自带重连 + CLOSED 后的兜底重连）
 */

export type SseEventName = "connected" | "status" | "heartbeat" | "alert" | "system" | "progress"

export interface EventStreamHandlers {
  onEvent?: (event: SseEventName, data: any) => void
  /** 连接状态变化：true=已连接，false=已断开 */
  onStatusChange?: (connected: boolean) => void
}

const EVENT_NAMES: SseEventName[] = ["connected", "status", "heartbeat", "alert", "system", "progress"]

/** 基础地址：mock 开关置 true 时发往本地 mock 服务，否则生产同源留空、开发指向 FastAPI */
const BASE_URL = import.meta.env.VITE_USE_MOCK === "true" ? "http://127.0.0.1:8001" : import.meta.env.VITE_BASE_URL || ""

/** 兜底重连间隔（毫秒），指数递增上限 15 秒 */
const RECONNECT_BASE_MS = 3000

const RECONNECT_MAX_MS = 15000

export class EventStream {
  private source: EventSource | null = null

  private handlers: EventStreamHandlers

  private retryTimer: ReturnType<typeof setTimeout> | null = null

  private retryDelay = RECONNECT_BASE_MS

  private closedByUser = false

  private _connected = false

  constructor(handlers: EventStreamHandlers = {}) {
    this.handlers = handlers
  }

  get connected() {
    return this._connected
  }

  /** 建立连接（重复调用会先关闭旧连接） */
  connect() {
    const token = getToken()
    if (!token) return
    this.closeSource()
    this.closedByUser = false
    const url = `${BASE_URL}/events?token=${encodeURIComponent(token)}`
    const source = new EventSource(url)
    this.source = source

    source.onopen = () => {
      this._connected = true
      this.retryDelay = RECONNECT_BASE_MS
      this.handlers.onStatusChange?.(true)
    }

    source.onerror = () => {
      // readyState 为 CLOSED 时 EventSource 不会自动重连，需要手动兜底
      this._connected = false
      this.handlers.onStatusChange?.(false)
      if (source.readyState === EventSource.CLOSED && !this.closedByUser) {
        this.scheduleReconnect()
      }
    }

    EVENT_NAMES.forEach((name) => {
      source.addEventListener(name, (event) => {
        const raw = (event as MessageEvent).data
        let data: any = null
        try {
          data = raw ? JSON.parse(raw) : null
        } catch {
          data = raw
        }
        this.handlers.onEvent?.(name, data)
      })
    })
  }

  /** 主动断开（不再自动重连） */
  close() {
    this.closedByUser = true
    if (this.retryTimer) {
      clearTimeout(this.retryTimer)
      this.retryTimer = null
    }
    this.closeSource()
    if (this._connected) {
      this._connected = false
      this.handlers.onStatusChange?.(false)
    }
  }

  private closeSource() {
    if (this.source) {
      this.source.close()
      this.source = null
    }
  }

  private scheduleReconnect() {
    if (this.retryTimer) return
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      if (!this.closedByUser) this.connect()
    }, this.retryDelay)
    this.retryDelay = Math.min(this.retryDelay * 2, RECONNECT_MAX_MS)
  }
}
