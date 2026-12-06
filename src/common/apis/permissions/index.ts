import type * as Permissions from "./type"
import { request } from "@/http/axios"

/** 权限列表（全量返回，无分页） */
export function permissionsApi() {
  return request<Permissions.PermissionItem[]>({
    url: "/permissions",
    method: "get"
  })
}

/** 新增权限 */
export function createPermissionApi(data: Permissions.CreatePermissionRequestData) {
  return request<Permissions.PermissionItem>({
    url: "/permissions",
    method: "post",
    data
  })
}

/** 修改权限（name 不可改；请求体携带 description 与三个类型标记，三类型全 0 由后端 400 兜底） */
export function updatePermissionApi(permissionId: number, data: Permissions.UpdatePermissionRequestData) {
  return request<Permissions.PermissionItem>({
    url: `/permissions/${permissionId}`,
    method: "put",
    data
  })
}

/** 删除权限（内置权限由后端 400 拒绝） */
export function deletePermissionApi(permissionId: number) {
  return request<Permissions.DeletePermissionResponseData>({
    url: `/permissions/${permissionId}`,
    method: "delete"
  })
}
