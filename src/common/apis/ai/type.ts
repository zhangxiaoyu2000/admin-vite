/** AI 协作（/v1/ai/projects、/v1/progress、/v1/ai-chats、/v1/ai/account）接口类型定义 */

/** 进度事件所属 skill（契约枚举） */
export type ProgressSkill = "frontend-pipeline" | "backend-pipeline" | "issue-split" | "pr-review"

/** 进度事件阶段（契约枚举） */
export type ProgressStage = "requirement" | "develop" | "review" | "merge" | "done" | "failed"

/** 进度事件状态（契约枚举） */
export type ProgressStatus = "started" | "running" | "finished" | "failed"

/** AI 项目列表条目（GET /v1/ai/projects；id 为唯一关联键，name 仅展示） */
export interface AiProjectItem {
  /** 项目 ID（对应 cd_projects.id） */
  id: number
  /** 项目名称（允许同名，需结合 folder_path 区分） */
  name: string
  /** 文件夹路径（如 "团队A/后端"） */
  folder_path: string
  /** 仓库地址（key:value） */
  repo: Record<string, string>
  /** 是否私有仓库 */
  is_private: boolean
  /** 项目类型：mono 单体 / distributed 分布式 */
  project_type: string
}

/** 进度事件 detail（自由键值，常见键见契约，其余键由 skill 自定） */
export interface ProgressDetail {
  /** issue 概要，如 "#12" */
  issue?: string
  /** PR 概要，如 "#34" */
  pr?: string
  /** 进度说明 */
  message?: string
  /** 相关链接 */
  url?: string
  /** 其余自由键值 */
  [key: string]: unknown
}

/** POST /v1/progress 入参（AI 账户调用，前端不调用，仅类型完备） */
export interface CreateProgressRequestData {
  /** 项目 ID（必填，对应 cd_projects.id） */
  project_id: number
  /** 所属 skill（必填） */
  skill: ProgressSkill
  /** 当前阶段（必填） */
  stage: ProgressStage
  /** 当前状态（必填） */
  status: ProgressStatus
  /** 事件明细（可选） */
  detail?: ProgressDetail
}

/** POST /v1/progress 出参（notified=是否同时产生 pipeline 通知） */
export interface CreateProgressResponseData {
  /** 进度事件 ID */
  id: number
  /** 是否同时产生 pipeline 通知 */
  notified: boolean
}

/** GET /v1/progress 入参（query 传参） */
export interface ListProgressRequestData {
  /** 项目 ID（不传=全部项目） */
  project_id?: number
  /** 单页条数（默认 50） */
  limit?: number
  /** 偏移量（默认 0） */
  offset?: number
}

/** 进度事件记录 */
export interface ProgressItem {
  /** 进度事件 ID */
  id: number
  /** 项目 ID */
  project_id: number
  /** 项目名称（写入时快照，仅展示） */
  project_name: string
  /** 所属 skill */
  skill: ProgressSkill
  /** 当前阶段 */
  stage: ProgressStage
  /** 当前状态 */
  status: ProgressStatus
  /** 事件明细（无明细时为 null） */
  detail: ProgressDetail | null
  /** 事件时间 */
  created_at: string
}

/** GET /v1/progress 出参（按时间倒序） */
export interface ListProgressResponseData {
  /** 符合条件的总条数 */
  total: number
  /** 当前页进度事件 */
  items: ProgressItem[]
}

/** 项目摘要中的进行中条目 */
export interface ProgressRunningItem {
  /** 所属 skill */
  skill: ProgressSkill
  /** 当前阶段 */
  stage: ProgressStage
  /** 事件明细（无明细时为 null） */
  detail: ProgressDetail | null
}

/** 项目摘要中的最近事件条目 */
export interface ProgressRecentItem {
  /** 所属 skill */
  skill: ProgressSkill
  /** 当前阶段 */
  stage: ProgressStage
  /** 当前状态 */
  status: ProgressStatus
  /** 事件时间 */
  created_at: string
}

/** GET /v1/progress/summary 出参条目（按 project_id 聚合） */
export interface ProgressSummaryItem {
  /** 项目 ID */
  project_id: number
  /** 项目名称（写入时快照，仅展示） */
  project_name: string
  /** 当前阶段 */
  current_stage: ProgressStage
  /** 最近事件时间 */
  last_event_at: string
  /** 进行中的条目 */
  running: ProgressRunningItem[]
  /** 最近事件时间线 */
  recent: ProgressRecentItem[]
}

/** 会话状态（closed 只读：可看历史不可发言） */
export type AiChatStatus = "open" | "closed"

/** 需求分析会话条目 */
export interface AiChatItem {
  /** 会话 ID */
  id: number
  /** 绑定的项目 ID */
  project_id: number
  /** 绑定的项目名称（仅展示） */
  project_name: string
  /** 会话标题 */
  title: string
  /** 会话状态 */
  status: AiChatStatus
  /** 创建者用户名（契约暂未定义；缺失时按可写兼容，后端升级后应返回） */
  created_by?: string
  /** 是否可写（契约暂未定义；false=成员只读，缺失时按可写兼容） */
  can_write?: boolean
  /** 创建时间 */
  created_at: string
  /** 最近消息时间 */
  last_message_at: string
}

/** GET /v1/ai-chats/pending 出参条目（AI 账户专用，按 last_message_at 升序） */
export interface AiChatPendingItem {
  /** 会话 ID */
  id: number
  /** 绑定的项目 ID */
  project_id: number
  /** 绑定的项目名称（仅展示） */
  project_name: string
  /** 会话标题 */
  title: string
  /** AI 未处理的消息数 */
  unread_count: number
  /** 最近消息时间 */
  last_message_at: string
}

/** POST /v1/ai-chats 入参 */
export interface CreateAiChatRequestData {
  /** 项目 ID（必填，对应 cd_projects.id） */
  project_id: number
  /** 会话标题（可选，不传由后端按首条消息摘要生成） */
  title?: string
}

/** POST /v1/ai-chats 出参（新建会话必为 open） */
export interface CreateAiChatResponseData {
  /** 会话 ID */
  id: number
  /** 绑定的项目 ID */
  project_id: number
  /** 绑定的项目名称（仅展示） */
  project_name: string
  /** 会话标题 */
  title: string
  /** 会话状态 */
  status: "open"
  /** 创建者用户名（契约暂未定义；缺失时按可写兼容，后端升级后应返回） */
  created_by?: string
  /** 是否可写（契约暂未定义；false=成员只读，缺失时按可写兼容） */
  can_write?: boolean
}

/** 会话消息发送方 */
export type AiChatMessageRole = "user" | "ai"

/** 会话消息类型（content 均为 markdown） */
export type AiChatMessageKind = "message" | "question" | "summary"

/** 会话消息条目 */
export interface AiChatMessageItem {
  /** 消息 ID（after_id 增量拉取依据） */
  id: number
  /** 发送方 */
  role: AiChatMessageRole
  /** 消息类型 */
  kind: AiChatMessageKind
  /** 消息内容（markdown） */
  content: string
  /** 澄清选项（仅 question 帧有值，其余为空） */
  options?: string[]
  /** 消息时间 */
  created_at: string
}

/** GET /v1/ai-chats/{chat_id}/messages 入参（query 传参） */
export interface ListAiChatMessagesRequestData {
  /** 只取该消息 ID 之后的消息（断线重连增量补拉） */
  after_id?: number
}

/** POST /v1/ai-chats/{chat_id}/close 出参（关闭后上下文归档） */
export interface CloseAiChatResponseData {
  /** 会话 ID */
  id: number
  /** 会话状态（关闭成功必为 closed） */
  status: "closed"
}

/** GET /v1/ai/account 出参（token 原文不返回） */
export interface AiAccountItem {
  /** AI 服务账户用户名 */
  username: string
  /** 账户角色（契约示例为 "ai"） */
  role: string
  /** 账户状态（契约示例为 "active"） */
  status: string
  /** 当前长期 JWT 的签发时间 */
  token_issued_at: string
}

/** POST /v1/ai/account/reset-token 出参（新 token 仅此一次明文返回） */
export interface ResetAiAccountTokenResponseData {
  /** 新长期 JWT（旧 token 立即失效） */
  token: string
}
