import type * as System from "./type"
import { request } from "@/http/axios"

/** 用户列表（含角色） */
export function usersApi() {
  return request<System.UserItem[]>({
    url: "/users",
    method: "get"
  })
}

/** 系统配置（数据库密码等敏感项已由后端脱敏） */
export function configApi() {
  return request<Record<string, any>>({
    url: "/config",
    method: "get"
  })
}

/** IP 黑名单（最近 100 条） */
export function blacklistApi() {
  return request<System.BlacklistItem[]>({
    url: "/blacklist",
    method: "get"
  })
}
