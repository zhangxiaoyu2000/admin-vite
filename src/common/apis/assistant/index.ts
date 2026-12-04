import type * as Assistant from "./type"
import { request } from "@/http/axios"

/** 提问并触发一次采集 + AI 分析（耗时 3~20 秒，超时放宽到 60 秒） */
export function askApi(question: string) {
  return request<Assistant.AskResponseData>({
    url: "/assistant/ask",
    method: "post",
    data: { question },
    timeout: 60000
  })
}

/** 恢复当前用户的暂存问答（时间正序，仅本人） */
export function listMessagesApi() {
  return request<Assistant.AssistantMessageItem[]>({
    url: "/assistant/messages",
    method: "get"
  })
}

/** 清空当前用户的暂存问答 */
export function clearMessagesApi() {
  return request<Assistant.ClearResponseData>({
    url: "/assistant/messages",
    method: "delete"
  })
}
