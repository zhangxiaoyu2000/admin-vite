import type { BoxState, HostStatus } from "@@/apis/platform/type"

/** el-tag 支持的配色类型（与 Element Plus 保持一致） */
export type StatusTagType = "primary" | "success" | "warning" | "info" | "danger"

/** 主机状态展示文案与配色（HostStatus 枚举见契约 04 §3.1） */
export const hostStatusMap: Record<HostStatus, { text: string, type: StatusTagType }> = {
  online: { text: "在线", type: "success" },
  draining: { text: "排空", type: "warning" },
  offline: { text: "离线", type: "danger" }
}

/** 盒子状态展示文案与配色（BoxState 枚举见契约 04 §6.1） */
export const boxStateMap: Record<BoxState, { text: string, type: StatusTagType }> = {
  creating: { text: "创建中", type: "warning" },
  starting: { text: "启动中", type: "warning" },
  running: { text: "运行中", type: "success" },
  paused: { text: "已暂停", type: "info" },
  stopping: { text: "停止中", type: "warning" },
  stopped: { text: "已停止", type: "info" },
  migrating: { text: "迁移中", type: "warning" },
  destroying: { text: "销毁中", type: "danger" },
  destroyed: { text: "已销毁", type: "info" },
  failed: { text: "失败", type: "danger" }
}

/** 使用率百分比：分母为 0 或异常值时归零，并夹在 0~100 便于进度条展示 */
export function percentOf(used: number, total: number) {
  const value = Number(total)
  if (!value) {
    return 0
  }
  return Math.min(100, Math.max(0, (Number(used) || 0) / value * 100))
}

/** 内存（MiB）展示：契约单位为 MiB，不做单位换算避免口径歧义 */
export function formatMb(value: number) {
  return `${Number(value) || 0} MiB`
}

/** 磁盘（GiB）展示：契约单位为 GiB */
export function formatGb(value: number) {
  return `${Number(value) || 0} GiB`
}

/** 字节数展示（盒子 stats 的网络收发量，非速率，故不带 /s） */
export function formatBytes(value: number) {
  const bytes = Number(value) || 0
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 ** 2) {
    return `${(bytes / 1024).toFixed(1)} KiB`
  }
  if (bytes < 1024 ** 3) {
    return `${(bytes / 1024 ** 2).toFixed(1)} MiB`
  }
  return `${(bytes / 1024 ** 3).toFixed(2)} GiB`
}

/** CPU 使用核数展示：0<v<1 显示 <1，其余保留一位小数（P1-05） */
export function formatCpu(value: number) {
  const cores = Number(value) || 0
  if (cores > 0 && cores < 1) {
    return "<1"
  }
  return cores.toFixed(1)
}
