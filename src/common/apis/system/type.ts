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

/** GET /blacklist 中的封禁记录 */
export interface BlacklistItem {
  ip: string
  reason: string
  hit_count: number
  blocked_at: string
  unblock_at: string
  status: string
}
