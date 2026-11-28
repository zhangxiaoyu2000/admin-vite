/** 监控与分析相关接口类型定义（对应 FastAPI 返回结构） */

/** GET /health */
export interface HealthResponseData {
  status: string
  service: string
  version: string
  timestamp: string
  collect_script_ok: boolean
  opencode_available: boolean
  monitor_running: boolean
  sse_subscribers: number
  database_ok: boolean
}

/** AI 分析结果中的问题项 */
export interface AnalysisIssue {
  severity: string
  message: string
}

/** 分析结果（normalize_analysis 归一化后的结构） */
export interface AnalysisResult {
  /** 模型名（glm-4.7-flash 等）或降级原因（fallback / quota_exhausted 等） */
  source: string
  health_level: "healthy" | "warning" | "critical" | "unknown"
  summary: string
  issues: AnalysisIssue[]
  recommendations: string[]
  raw_output?: string
  error?: string | null
}

/** collect.sh 输出的采集快照（结构见 SYSTEM_DESIGN.md §5.1） */
export interface StatusSnapshot {
  timestamp: string
  host: Record<string, any>
  cpu: Record<string, any>
  memory: Record<string, any>
  disk: Array<Record<string, any>>
  disk_inode?: Record<string, any>
  network: Record<string, any>
  processes: Record<string, any>
  services: Record<string, any>
  loadavg?: Record<string, any>
  security?: Record<string, any>
  [key: string]: any
}

/** GET/POST /analyze 响应 */
export interface AnalyzeResponseData {
  timestamp: string
  status: StatusSnapshot
  analysis: AnalysisResult
  elapsed_ms: number
  collect_id?: number
  analysis_id?: number
}
