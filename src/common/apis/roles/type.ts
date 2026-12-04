/** 角色管理接口类型定义 */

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
