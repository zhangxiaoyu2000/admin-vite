import type { AxiosInstance, AxiosRequestConfig } from "axios"
import { getToken } from "@@/utils/local-storage"
import axios from "axios"
import { get, merge } from "lodash-es"
import { useUserStore } from "@/pinia/stores/user"

declare module "axios" {
  interface AxiosRequestConfig {
    /** 为 true 时拦截器不弹全局错误提示，由调用方自行处理 */
    skipErrorMessage?: boolean
  }
}

/** 创建请求实例 */
function createInstance() {
  // 创建一个 axios 实例命名为 instance
  const instance = axios.create()
  // 请求拦截器
  instance.interceptors.request.use(
    // 发送之前
    config => config,
    // 发送失败
    error => Promise.reject(error)
  )
  // 响应拦截器（FastAPI 直接返回业务 JSON，无 code 信封；错误信息在 detail 字段）
  instance.interceptors.response.use(
    (response) => {
      // FastAPI 不做统一响应包装，业务数据与二进制数据都原样返回
      return response.data
    },
    (error) => {
      // status 是 HTTP 状态码
      const status = get(error, "response.status")
      const detail = get(error, "response.data.detail")
      // FastAPI HTTPException 的错误信息在 detail 中（字符串、对象 {message} 或 pydantic 校验数组）
      const detailMessage = typeof detail === "string"
        ? detail
        : detail && typeof detail === "object" && typeof (detail as any).message === "string"
          ? (detail as any).message
          : undefined
      const message = detailMessage
        ?? (Array.isArray(detail)
          ? detail.map((it: any) => it?.msg || JSON.stringify(it)).join("; ")
          : undefined)
      switch (status) {
        case 400:
          error.message = message || "请求错误"
          break
        case 401:
          // Token 缺失/无效/过期、登录失败
          error.message = message || "未授权"
          useUserStore().logout()
          break
        case 403:
          error.message = message || "拒绝访问"
          break
        case 404:
          error.message = message || "请求地址出错"
          break
        case 408:
          error.message = "请求超时"
          break
        case 409:
          // 数据冲突（重复会话、最后一个 owner、状态冲突等）：detail.message 为中文业务说明
          error.message = message || "数据冲突，请刷新后重试"
          break
        case 429: {
          const retryAfter = get(error, "response.headers.retry-after")
          error.message = message || `请求过于频繁已限流${retryAfter ? `，${retryAfter} 秒后解封` : ""}`
          break
        }
        case 500:
          error.message = message || "服务器内部错误"
          break
        case 502:
          error.message = "网关错误"
          break
        case 503:
          error.message = message || "服务不可用"
          break
        case 504:
          error.message = "网关超时"
          break
        default:
          error.message = message || error.message || "网络错误"
      }
      if (!get(error, "config.skipErrorMessage")) {
        ElMessage.error(error.message)
      }
      return Promise.reject(error)
    }
  )
  return instance
}

/** 创建请求方法 */
function createRequest(instance: AxiosInstance) {
  return <T>(config: AxiosRequestConfig): Promise<T> => {
    const token = getToken()
    // 默认配置
    const defaultConfig: AxiosRequestConfig = {
      // 接口地址（VITE_USE_MOCK 为 true 时发往本地 mock 服务）
      baseURL: import.meta.env.VITE_USE_MOCK === "true" ? "http://127.0.0.1:8001" : import.meta.env.VITE_BASE_URL,
      // 请求头
      headers: {
        // 携带 Token
        "Authorization": token ? `Bearer ${token}` : undefined,
        "Content-Type": "application/json"
      },
      // 请求体
      data: {},
      // 请求超时（/analyze 等慢接口在调用处单独覆盖）
      timeout: 15000,
      // 跨域请求时是否携带 Cookies
      withCredentials: false
    }
    // 将默认配置 defaultConfig 和传入的自定义配置 config 进行合并成为 mergeConfig
    const mergeConfig = merge(defaultConfig, config)
    return instance(mergeConfig)
  }
}

/** 用于请求的实例 */
const instance = createInstance()

/** 用于请求的方法 */
export const request = createRequest(instance)
