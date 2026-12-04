import type * as Roles from "./type"
import { request } from "@/http/axios"

/** 角色列表（含已绑定权限标识） */
export function rolesApi() {
  return request<Roles.RoleItem[]>({
    url: "/roles",
    method: "get"
  })
}
