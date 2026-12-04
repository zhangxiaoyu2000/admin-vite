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

/** 新增用户 */
export function createUserApi(data: System.CreateUserRequestData) {
  return request<System.CreateUserResponseData>({
    url: "/users",
    method: "post",
    data
  })
}

/** 编辑用户基本信息与启停状态 */
export function updateUserApi(userId: number, data: System.UpdateUserRequestData) {
  return request<System.UpdateUserResponseData>({
    url: `/users/${userId}`,
    method: "put",
    data
  })
}

/** 重置用户密码 */
export function updateUserPasswordApi(userId: number, data: System.UpdateUserPasswordRequestData) {
  return request<System.UpdateUserPasswordResponseData>({
    url: `/users/${userId}/password`,
    method: "put",
    data
  })
}

/** 分配用户角色（空数组表示清空） */
export function updateUserRolesApi(userId: number, data: System.UpdateUserRolesRequestData) {
  return request<System.UpdateUserRolesResponseData>({
    url: `/users/${userId}/roles`,
    method: "put",
    data
  })
}
