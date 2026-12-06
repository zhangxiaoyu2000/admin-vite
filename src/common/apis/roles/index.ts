import type * as Roles from "./type"
import { request } from "@/http/axios"

/** 角色列表（含已绑定权限标识） */
export function rolesApi() {
  return request<Roles.RoleItem[]>({
    url: "/roles",
    method: "get"
  })
}

/** 新增角色 */
export function createRoleApi(data: Roles.CreateRoleRequestData) {
  return request<Roles.RoleItem>({
    url: "/roles",
    method: "post",
    data
  })
}

/** 更新角色描述（name 不可改，请求体仅含 description） */
export function updateRoleApi(roleId: number, data: Roles.UpdateRoleRequestData) {
  return request<Roles.RoleItem>({
    url: `/roles/${roleId}`,
    method: "put",
    data
  })
}

/** 删除角色（admin 角色不可删、仍有用户绑定时后端返回 400） */
export function deleteRoleApi(roleId: number) {
  return request<Roles.DeleteRoleResponseData>({
    url: `/roles/${roleId}`,
    method: "delete"
  })
}

/** 分配角色权限（可传空数组清空） */
export function updateRolePermissionsApi(roleId: number, data: Roles.UpdateRolePermissionsRequestData) {
  return request<Roles.UpdateRolePermissionsResponseData>({
    url: `/roles/${roleId}/permissions`,
    method: "put",
    data
  })
}
