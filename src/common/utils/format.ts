/** 展示层格式化工具 */

/** 网速：字节/秒 → 人类可读 */
export function fmtBytes(n: number) {
  const v = Number(n) || 0
  if (v < 1024) return `${v} B/s`
  if (v < 1048576) return `${(v / 1024).toFixed(1)} KB/s`
  return `${(v / 1048576).toFixed(2)} MB/s`
}

/** 运行时长：秒 → "3 天 4 小时" */
export function fmtUptime(s: number) {
  const sec = Number(s) || 0
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  return `${d ? `${d} 天 ` : ""}${h} 小时`
}

/** 进度条颜色：≥90 危险，≥75 警告 */
export function barColor(pct: number) {
  const v = Number(pct) || 0
  if (v >= 90) return "var(--el-color-danger)"
  if (v >= 75) return "var(--el-color-warning)"
  return "var(--el-color-success)"
}

/** health_level → Element Plus 标签类型 */
export function healthTagType(level: string) {
  switch (level) {
    case "healthy":
      return "success"
    case "warning":
      return "warning"
    case "critical":
      return "danger"
    default:
      return "info"
  }
}

/** severity → 标签类型 */
export function severityTagType(severity: string) {
  switch (severity) {
    case "critical":
    case "error":
      return "danger"
    case "warning":
      return "warning"
    default:
      return "info"
  }
}
