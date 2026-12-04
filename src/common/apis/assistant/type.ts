/** 悬浮 AI 助手接口类型定义（对应 FastAPI 返回结构，无 {code,data} 信封） */

/** 分析结果中的问题项 */
export interface AssistantIssue {
  /** 严重程度（critical / warning / info 等） */
  severity: string
  /** 问题描述 */
  message: string
}

/** AI 分析结果 */
export interface AssistantAnalysis {
  /** 健康等级：healthy / warning / critical / unknown */
  health_level: "healthy" | "warning" | "critical" | "unknown"
  /** 分析摘要 */
  summary: string
  /** 发现的问题列表 */
  issues: AssistantIssue[]
  /** 建议 */
  recommendations: string[]
  /** 来源：模型名（如 glm-4.7-flash）或降级标识（fallback / error） */
  source: string
  /** 降级原因（source 为 fallback / error 时附带） */
  error?: string | null
}

/** POST /assistant/ask 响应 */
export interface AskResponseData {
  /** 分析时间戳 */
  timestamp: string
  /** 用户提问原文 */
  question: string
  /** AI 分析结果 */
  analysis: AssistantAnalysis
  /** 本次分析耗时（毫秒） */
  elapsed_ms: number
  /** 采集记录 ID */
  collect_id: number
  /** 分析记录 ID */
  analysis_id: number
  /** 消息记录 ID */
  message_id: number
}

/** GET /assistant/messages 中的暂存消息记录（时间正序，仅本人） */
export interface AssistantMessageItem {
  /** 消息 ID */
  id: number
  /** 用户提问原文 */
  question: string
  /** 分析摘要 */
  summary: string
  /** 健康等级 */
  health_level: "healthy" | "warning" | "critical" | "unknown"
  /** 采集记录 ID */
  collect_id: number
  /** 分析记录 ID */
  analysis_id: number
  /** 创建时间 */
  created_at: string
}

/** DELETE /assistant/messages 响应 */
export interface ClearResponseData {
  /** 清除的消息条数 */
  cleared: number
}
