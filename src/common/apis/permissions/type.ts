/** 权限接口类型定义 */

/** GET /permissions 中的权限记录 */
export interface PermissionItem {
  /** 权限 ID */
  id: number
  /** 权限标识，如 "config" */
  name: string
  /** 权限描述 */
  description: string
  /** 创建时间 */
  created_at: string
}
