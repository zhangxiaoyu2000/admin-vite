/** 通知（消息）接口类型定义 */

/** GET /notifications 入参（query 传参） */
export interface ListNotificationsRequestData {
  /** 单页条数（1~100，默认 20） */
  limit?: number
  /** 偏移量（≥0，默认 0） */
  offset?: number
  /** 消息类型（alert|system|pipeline|cd，不传=全部） */
  type?: "alert" | "system" | "pipeline" | "cd"
  /** 是否仅未读（默认 false） */
  unread_only?: boolean
}

/** GET /notifications 中的消息记录 */
export interface NotificationItem {
  /** 消息 ID */
  id: number
  /** 消息来源，如 "sse"、"system" */
  source: string
  /**
   * 消息类型：alert 预警 / system 系统 / pipeline 进度（AI skills 上报的流水线事件，source=ai） / cd 部署（部署事件）
   */
  type: "alert" | "system" | "pipeline" | "cd"
  /** 消息内容（自由结构；pipeline/cd 约定 `{ project, skill, stage, status, message }`，其余类型下游消费处自行收窄） */
  content: Record<string, unknown>
  /** 是否已读 */
  is_read: boolean
  /** 创建时间 */
  created_at: string
}

/** GET /notifications/{id} 出参（与列表条目同构，对象本身即详情） */
export type NotificationDetail = NotificationItem

/** GET /notifications 出参（时间倒序、仅本人，服务端行为） */
export interface ListNotificationsResponseData {
  /** 符合条件的总条数 */
  total: number
  /** 当前页消息列表 */
  list: NotificationItem[]
}

/** GET /notifications/unread-count 出参 */
export interface UnreadCountResponseData {
  /** 未读消息数 */
  count: number
}

/** PUT /notifications/{id}/read 出参（幂等，服务端保证） */
export interface MarkNotificationReadResponseData {
  /** 是否标记成功 */
  ok: boolean
}

/** PUT /notifications/read-all 出参 */
export interface MarkAllNotificationsReadResponseData {
  /** 本次标记为已读的条数 */
  updated: number
}

/** DELETE /notifications/{id} 出参（幂等，服务端保证） */
export interface DeleteNotificationResponseData {
  /** 是否删除成功 */
  ok: boolean
}

/** DELETE /notifications 出参 */
export interface ClearNotificationsResponseData {
  /** 本次清空的条数 */
  cleared: number
}
