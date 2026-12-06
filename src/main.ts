/* eslint-disable perfectionist/sort-imports */

// core
import { ElMessage, ElMessageBox } from "element-plus"
import { registerSW } from "virtual:pwa-register"
import { setupPwaInstall } from "@@/composables/usePwaInstall"
import { pinia } from "@/pinia"
import { router } from "@/router"
import { installPlugins } from "@/plugins"
import App from "@/App.vue"
// css
import "normalize.css"
import "nprogress/nprogress.css"
import "element-plus/dist/index.css"
import "element-plus/theme-chalk/dark/css-vars.css"
import "vxe-table/lib/style.css"
import "@@/assets/styles/index.scss"
import "virtual:uno.css"

// 创建应用实例
const app = createApp(App)

// 安装插件（全局组件、自定义指令等）
installPlugins(app)

// #region PWA：启动阶段绑定安装事件
// 必须早于「我的」页等懒加载页面，否则 beforeinstallprompt 可能已触发丢失；幂等，不会重复监听
setupPwaInstall()
// #endregion

// 安装 pinia 和 router
app.use(pinia).use(router)

// router 准备就绪后挂载应用
router.isReady().then(() => {
  app.mount("#app")
})

// #region PWA：注册 Service Worker
/** 仅在 HTTPS 或 localhost 的生产构建中注册，开发环境（pnpm dev）不注册 */
function canRegisterServiceWorker() {
  const { protocol, hostname } = window.location
  const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1"
  return import.meta.env.PROD && (window.isSecureContext || protocol === "https:" || isLocalhost)
}

if (canRegisterServiceWorker()) {
  const updateServiceWorker = registerSW({
    // 有新版本在等待激活：提示刷新，确认后发送 SKIP_WAITING 并自动重载页面
    onNeedRefresh() {
      ElMessageBox.confirm("应用有新版本可用，刷新后即可使用最新功能", "发现新版本", {
        confirmButtonText: "立即刷新",
        cancelButtonText: "稍后",
        type: "info"
      })
        .then(() => updateServiceWorker(true))
        .catch(() => {
          // 用户选择稍后刷新：保留当前页面，下次有新版本激活时仍会再次提示
        })
    },
    // 首次安装完成，应用壳与静态资源已预缓存，断网可打开
    onOfflineReady() {
      ElMessage.success("离线资源已缓存，断网也能打开应用")
    }
  })
}
// #endregion
