import type * as Permissions from "./type"
import { request } from "@/http/axios"

/** 权限列表（全量返回，无分页） */
export function permissionsApi() {
  return request<Permissions.PermissionItem[]>({
    url: "/permissions",
    method: "get"
  })
}
