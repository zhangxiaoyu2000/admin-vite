import type * as Ai from "./type"
import { request } from "@/http/axios"

// #region 进度查询（平台 → 浏览器）
/** 进度事件列表（时间倒序，可按项目筛选，limit/offset 分页） */
export function listProgressApi(params?: Ai.ListProgressRequestData) {
  return request<Ai.ListProgressResponseData>({
    url: "/v1/progress",
    method: "get",
    params
  })
}

/** 进度按项目聚合摘要（首页进度卡片与项目详情 AI 区共用） */
export function progressSummaryApi() {
  return request<Ai.ProgressSummaryItem[]>({
    url: "/v1/progress/summary",
    method: "get"
  })
}
// #endregion

// #region AI 项目列表（id 为唯一关联键，name 仅展示）
/** AI 项目列表（repo 可选，精确匹配项目 repo 的任一 value） */
export function listAiProjectsApi(repo?: string) {
  return request<Ai.AiProjectItem[]>({
    url: "/v1/ai/projects",
    method: "get",
    params: repo ? { repo } : undefined
  })
}
// #endregion

// #region 需求分析会话（REST 部分，WS 在聊天室页面内单独实现）
/** 当前用户的历史会话列表（按项目绑定） */
export function listAiChatsApi() {
  return request<Ai.AiChatItem[]>({
    url: "/v1/ai-chats",
    method: "get"
  })
}

/** 新建会话（title 不传时由后端按首条消息摘要生成） */
export function createAiChatApi(data: Ai.CreateAiChatRequestData, config?: { skipErrorMessage?: boolean }) {
  return request<Ai.CreateAiChatResponseData>({
    url: "/v1/ai-chats",
    method: "post",
    data,
    ...config
  })
}

/** 会话消息（升序；after_id 增量拉取，断线重连后补拉） */
export function listAiChatMessagesApi(chatId: number, params?: Ai.ListAiChatMessagesRequestData) {
  return request<Ai.AiChatMessageItem[]>({
    url: `/v1/ai-chats/${chatId}/messages`,
    method: "get",
    params
  })
}

/** 关闭会话（仅创建者本人；关闭后只读，AI 侧退出该会话连接） */
export function closeAiChatApi(chatId: number) {
  return request<Ai.CloseAiChatResponseData>({
    url: `/v1/ai-chats/${chatId}/close`,
    method: "post"
  })
}
// #endregion

// #region AI 服务账户（管理员权限）
/** AI 服务账户状态（token 原文不返回） */
export function getAiAccountApi() {
  return request<Ai.AiAccountItem>({
    url: "/v1/ai/account",
    method: "get"
  })
}

/** 重置 AI 服务账户 token（旧 token 立即失效，新 token 仅此一次明文返回） */
export function resetAiAccountTokenApi() {
  return request<Ai.ResetAiAccountTokenResponseData>({
    url: "/v1/ai/account/reset-token",
    method: "post"
  })
}
// #endregion
