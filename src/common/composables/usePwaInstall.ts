/**
 * PWA 安装提示 Composable
 * - 入口：安装提示组件 PwaInstallPrompt（「我的」页调用），或需要自定义「添加到主屏幕」入口的页面直接调用
 * - 绑定时机：事件在应用启动阶段由 setupPwaInstall() 绑定（src/main.ts 调用一次），不依赖组件/页面何时被引入，避免懒加载页打开前事件已丢失
 * - 职责：监听 beforeinstallprompt 暂存安装事件，对外暴露 canInstall / isInstalled / promptInstall；用户关闭提示后写入 localStorage，之后不再自动提示
 * - 兼容：不支持 beforeinstallprompt 的浏览器（如 iOS Safari、桌面 Firefox）canInstall 恒为 false，按普通网页使用，不做降级弹窗
 * - 说明：安装事件是一次性的，用完即丢弃，等浏览器下一次触发再更新
 */

/** 用户关闭安装提示后写入 localStorage 的 key */
const DISMISS_STORAGE_KEY = "pwa-install-prompt-dismissed"

/** beforeinstallprompt 事件（DOM 内置类型未提供，按规范补充声明） */
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed"
    platform: string
  }>
  prompt: () => Promise<void>
}

/** 安装结果：accepted 用户同意安装、dismissed 用户取消、unavailable 浏览器未提供安装事件 */
type PwaInstallOutcome = "accepted" | "dismissed" | "unavailable"

const hasWindow = typeof window !== "undefined"

/** 浏览器当前是否提供了安装能力（收到 beforeinstallprompt 且未被消费） */
const canInstall = ref(false)

/** 当前是否已经以「独立应用」方式运行（已安装或从桌面图标启动） */
const isInstalled = ref(hasWindow ? detectStandalone() : false)

/** 用户是否关闭过安装提示（关闭后不再自动展示） */
const isDismissed = ref(hasWindow ? readDismissed() : false)

/** 最近一次安装事件，只在模块内保存，避免注入到响应式状态 */
let deferredPrompt: BeforeInstallPromptEvent | null = null

/** 事件只绑定一次（模块级单例），多个组件同时使用时不会重复监听 */
let listenersBound = false

/** 是否以独立应用模式运行（Android/桌面看 display-mode，iOS 看 navigator.standalone） */
function detectStandalone() {
  const standaloneDisplayMode = window.matchMedia?.("(display-mode: standalone)").matches ?? false
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  return standaloneDisplayMode || iosStandalone
}

/** 读取用户的关闭选择（隐私模式下 localStorage 不可用则视为未关闭） */
function readDismissed() {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === "1"
  } catch {
    return false
  }
}

/** 持久化用户的关闭选择 */
function writeDismissed() {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, "1")
  } catch {
    // localStorage 不可用时仅本次会话生效，不阻断安装流程
  }
}

function handleBeforeInstallPrompt(event: Event) {
  // 取舍：无条件 preventDefault 会阻止浏览器自带的迷你安装栏，改由页面内提示组件统一引导；
  // 浏览器菜单的安装入口（地址栏安装图标、「安装应用」菜单项）不依赖该事件，用户仍可从菜单安装
  event.preventDefault()
  deferredPrompt = event as BeforeInstallPromptEvent
  canInstall.value = true
}

function handleAppInstalled() {
  deferredPrompt = null
  canInstall.value = false
  isInstalled.value = true
}

/**
 * 启动阶段绑定 PWA 安装事件（幂等）
 * - 由 src/main.ts 在应用启动时调用一次；必须早于「我的」页等懒加载页面，否则 beforeinstallprompt 会丢失
 * - 模块级状态只初始化一份，重复调用直接返回，不会重复监听
 */
export function setupPwaInstall() {
  if (!hasWindow || listenersBound) {
    return
  }
  listenersBound = true
  window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt)
  window.addEventListener("appinstalled", handleAppInstalled)
}

/** 主动关闭安装提示：记住选择，之后不再自动提示 */
function dismissInstallPrompt() {
  isDismissed.value = true
  writeDismissed()
}

/** 触发浏览器安装弹窗，返回用户的选择；事件不可用时返回 unavailable */
async function promptInstall(): Promise<PwaInstallOutcome> {
  const promptEvent = deferredPrompt
  if (!promptEvent) {
    return "unavailable"
  }
  // 安装事件只能使用一次，调用后立即清理，等待浏览器下一次触发
  deferredPrompt = null
  canInstall.value = false
  await promptEvent.prompt()
  const { outcome } = await promptEvent.userChoice
  // 用户在浏览器原生弹窗中选择取消，同样记住选择，避免反复打扰
  if (outcome === "dismissed") {
    dismissInstallPrompt()
  }
  return outcome
}

/** PWA 安装 Composable：只读取共享状态与动作，事件绑定由 setupPwaInstall() 在启动阶段完成 */
export function usePwaInstall() {
  // 幂等兜底：调用方漏调 setupPwaInstall() 时也不会永远拿不到安装事件（已绑定则直接返回）
  setupPwaInstall()
  return {
    canInstall,
    isInstalled,
    isDismissed,
    promptInstall,
    dismissInstallPrompt
  }
}
