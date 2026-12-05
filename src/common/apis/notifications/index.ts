import type * as Notifications from "./type"
import { request } from "@/http/axios"

/** 消息列表（时间倒序、仅本人；下拉最新 10 条、消息中心历史共用） */
export function notificationsApi(params?: Notifications.ListNotificationsRequestData) {
  return request<Notifications.ListNotificationsResponseData>({
    url: "/notifications",
    method: "get",
    params
  })
}

/** 未读消息数 */
export function unreadCountApi() {
  return request<Notifications.UnreadCountResponseData>({
    url: "/notifications/unread-count",
    method: "get"
  })
}

/** 消息详情（对象本身即详情，不存在时后端 404） */
export function notificationDetailApi(notificationId: number) {
  return request<Notifications.NotificationDetail>({
    url: `/notifications/${notificationId}`,
    method: "get"
  })
}

/** 标记单条消息为已读（幂等） */
export function markNotificationReadApi(notificationId: number) {
  return request<Notifications.MarkNotificationReadResponseData>({
    url: `/notifications/${notificationId}/read`,
    method: "put"
  })
}

/** 全部标记为已读 */
export function markAllNotificationsReadApi() {
  return request<Notifications.MarkAllNotificationsReadResponseData>({
    url: "/notifications/read-all",
    method: "put"
  })
}

/** 删除单条消息（幂等） */
export function deleteNotificationApi(notificationId: number) {
  return request<Notifications.DeleteNotificationResponseData>({
    url: `/notifications/${notificationId}`,
    method: "delete"
  })
}

/** 清空全部消息 */
export function clearNotificationsApi() {
  return request<Notifications.ClearNotificationsResponseData>({
    url: "/notifications",
    method: "delete"
  })
}
