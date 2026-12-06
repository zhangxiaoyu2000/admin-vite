/** 角色管理接口类型定义 */

/** POST /roles 入参 */
export interface CreateRoleRequestData {
  /** 角色标识（3~64 位字母数字下划线，唯一） */
  name: string
  /** 角色描述（选填） */
  description?: string
  /** 绑定的权限标识列表（默认 []） */
  permissions?: string[]
}

/** PUT /roles/{role_id} 入参（name 不可改，仅 description） */
export interface UpdateRoleRequestData {
  /** 角色描述 */
  description?: string
}

/** PUT /roles/{role_id}/permissions 入参 */
export interface UpdateRolePermissionsRequestData {
  /** 权限标识列表（可为空数组） */
  permissions: string[]
}

/** DELETE /roles/{role_id} 出参 */
export interface DeleteRoleResponseData {
  /** 是否删除成功 */
  ok: boolean
}

/** PUT /roles/{role_id}/permissions 出参 */
export interface UpdateRolePermissionsResponseData {
  /** 更新后的权限标识列表 */
  permissions: string[]
}

/** GET /roles 中的角色记录 */
export interface RoleItem {
  /** 角色 ID */
  id: number
  /** 角色标识 */
  name: string
  /** 角色描述 */
  description: string
  /** 已绑定的权限标识 */
  permissions: string[]
  /** 创建时间 */
  created_at: string
}
