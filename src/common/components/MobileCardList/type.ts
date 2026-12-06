/**
 * MobileCardList 通用移动端卡片列表类型定义
 * - items 行数据结构由调用方决定，组件只按 key / getter 取值
 * - 供用户 / 角色 / 权限 / 执行记录等列表页在 isMobile 时复用
 */

/** 卡片列表行数据：字段结构由调用方决定 */
export type MobileCardItem = Record<string, any>

/** 状态徽标配色（与 Element Plus el-tag 的 type 对齐） */
export type MobileCardTagType = "primary" | "success" | "warning" | "info" | "danger"

/** 状态徽标展示配置 */
export interface MobileCardStatus {
  /** 徽标文案 */
  text: string
  /** 徽标配色，缺省为 info */
  type?: MobileCardTagType
}

/** 状态映射：原始值 → 文案字符串，或 { 文案, 配色 }；未命中时回显原始值 */
export type MobileCardStatusMap = Record<string | number, MobileCardStatus | string>

/** 字段取值函数：用于嵌套字段、拼接展示等场景 */
export type MobileCardFieldGetter = (item: MobileCardItem) => unknown

/** 额外信息字段配置（主信息 / 次信息之外的 label-value 行） */
export interface MobileCardField {
  /** 字段名 */
  label: string
  /** 行数据中的字段 key（与 getter 二选一，getter 优先） */
  key?: string
  /** 自定义取值函数 */
  getter?: MobileCardFieldGetter
  /** 自定义格式化，返回值直接作为展示文本 */
  formatter?: (item: MobileCardItem) => string
}

/** 操作按钮配置 */
export interface MobileCardAction {
  /** 操作标识，触发 action 事件时回传 */
  key: string
  /** 按钮文案 */
  label: string
  /** 是否危险操作（红色） */
  danger?: boolean
  /** 是否禁用 */
  disabled?: boolean
}

/** MobileCardList 组件 props */
export interface MobileCardListProps {
  /** 列表数据 */
  items: MobileCardItem[]
  /** 加载中（展示骨架） */
  loading?: boolean
  /** 加载失败（展示失败态与重试入口） */
  failed?: boolean
  /** 数据总条数，用于计算总页数与展示总数 */
  total?: number
  /** 当前页（从 1 开始） */
  page?: number
  /** 每页条数 */
  pageSize?: number
  /** 主信息字段 key */
  titleKey?: string
  /** 主信息取值函数（优先于 titleKey，便于 display_name || username 兜底） */
  titleGetter?: (item: MobileCardItem) => unknown
  /** 次信息字段 key 列表，按顺序逐行展示，空值行自动跳过 */
  subtitleKeys?: string[]
  /** 状态字段 key */
  statusKey?: string
  /** 状态值映射 */
  statusMap?: MobileCardStatusMap
  /** 额外 label-value 字段配置 */
  fields?: MobileCardField[]
  /** 操作按钮配置 */
  actions?: MobileCardAction[]
  /** 直出的操作按钮数量上限，其余收进「更多」菜单，默认 2 */
  maxVisibleActions?: number
  /** 行唯一标识字段，默认 id */
  itemKey?: string
  /** 空态文案 */
  emptyText?: string
  /** 加载骨架卡片数量 */
  loadingRows?: number
}
