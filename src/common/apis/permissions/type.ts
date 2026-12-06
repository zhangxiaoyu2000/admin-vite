/** 权限接口类型定义 */

/** GET /permissions 中的权限记录 */
export interface PermissionItem {
  /** 权限 ID */
  id: number
  /** 权限标识，如 "config" */
  name: string
  /** 权限描述 */
  description: string
  /** 是否为菜单类型 */
  is_menu: boolean
  /** 是否为按钮类型 */
  is_button: boolean
  /** 是否为接口类型 */
  is_api: boolean
  /** 创建时间 */
  created_at: string
}

/** POST /permissions 请求体 */
export interface CreatePermissionRequestData {
  /** 权限标识（3~64 位字母数字下划线，唯一） */
  name: string
  /** 权限描述（选填） */
  description?: string
  /** 是否为菜单类型（选填，默认 false） */
  is_menu?: boolean
  /** 是否为按钮类型（选填，默认 false） */
  is_button?: boolean
  /** 是否为接口类型（选填，默认 false） */
  is_api?: boolean
}

/** PUT /permissions/{permission_id} 请求体（可修改描述与类型标记） */
export interface UpdatePermissionRequestData {
  /** 权限描述（传空字符串表示清空描述） */
  description?: string
  /** 是否为菜单类型（选填，默认 false） */
  is_menu?: boolean
  /** 是否为按钮类型（选填，默认 false） */
  is_button?: boolean
  /** 是否为接口类型（选填，默认 false） */
  is_api?: boolean
}

/** DELETE /permissions/{permission_id} 响应 */
export interface DeletePermissionResponseData {
  /** 是否删除成功 */
  ok: boolean
}
