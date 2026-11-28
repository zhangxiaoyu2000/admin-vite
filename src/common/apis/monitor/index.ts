import type * as Monitor from "./type"
import { request } from "@/http/axios"

/** 健康检查（公开接口，无鉴权） */
export function healthApi() {
  return request<Monitor.HealthResponseData>({
    url: "/health",
    method: "get"
  })
}

/** 触发一次采集 + AI 分析（耗时 3~20 秒，超时放宽到 60 秒） */
export function analyzeApi(extra: string) {
  return request<Monitor.AnalyzeResponseData>({
    url: "/analyze",
    method: "post",
    data: { extra },
    timeout: 60000
  })
}
