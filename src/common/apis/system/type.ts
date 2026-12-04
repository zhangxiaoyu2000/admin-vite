/** 系统管理接口类型定义 */

/** GET /users 中的用户记录 */
export interface UserItem {
  id: number
  username: string
  display_name: string
  status: number
  created_at: string
  /** GROUP_CONCAT 得到的角色名，如 "admin,viewer"；无角色为 null */
  roles: string | null
}

/** POST /users 入参 */
export interface CreateUserRequestData {
  /** 用户名（3~64 字符，全局唯一） */
  username: string
  /** 密码（至少 6 位） */
  password: string
  /** 显示名（选填） */
  display_name?: string
  /** 邮箱（选填） */
  email?: string
  /** 角色名数组（默认 []） */
  roles?: string[]
}

/** POST /users 与 PUT /users/{user_id} 返回的用户对象 */
export interface UserDetail {
  /** 用户 ID */
  id: number
  /** 用户名 */
  username: string
  /** 显示名 */
  display_name: string
  /** 邮箱 */
  email: string
  /** 角色名数组 */
  roles: string[]
  /** 状态：1 启用 / 0 停用 */
  status: number
  /** 创建时间 */
  created_at: string
}

/** PUT /users/{user_id} 入参（仅提交的字段会被更新） */
export interface UpdateUserRequestData {
  /** 显示名（选填） */
  display_name?: string
  /** 邮箱（选填，省略则不修改） */
  email?: string
  /** 状态：1 启用 / 0 停用（停用自己由后端 400 拦截） */
  status?: number
}

/** PUT /users/{user_id}/password 入参 */
export interface UpdateUserPasswordRequestData {
  /** 新密码（至少 6 位） */
  new_password: string
}

/** PUT /users/{user_id}/roles 入参 */
export interface UpdateUserRolesRequestData {
  /** 角色名数组，可空数组表示清空该用户角色 */
  roles: string[]
}

/** POST /users 出参（新用户对象） */
export type CreateUserResponseData = UserDetail

/** PUT /users/{user_id} 出参（更新后的用户对象） */
export type UpdateUserResponseData = UserDetail

/** PUT /users/{user_id}/password 出参 */
export interface UpdateUserPasswordResponseData {
  /** 成功标识，固定为 true */
  ok: boolean
}

/** PUT /users/{user_id}/roles 出参 */
export interface UpdateUserRolesResponseData {
  /** 分配后的角色名数组 */
  roles: string[]
}

/** GET /blacklist 中的封禁记录 */
export interface BlacklistItem {
  ip: string
  reason: string
  hit_count: number
  blocked_at: string
  unblock_at: string
  status: string
}
