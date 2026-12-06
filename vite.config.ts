/// <reference types="vitest/config" />

import { resolve } from "node:path"
import vue from "@vitejs/plugin-vue"
import UnoCSS from "unocss/vite"
import AutoImport from "unplugin-auto-import/vite"
import SvgComponent from "unplugin-svg-component/vite"
import { ElementPlusResolver } from "unplugin-vue-components/resolvers"
import Components from "unplugin-vue-components/vite"
import { defineConfig, loadEnv } from "vite"
import { ViteMcp } from "vite-plugin-mcp"
import { VitePWA } from "vite-plugin-pwa"
import svgLoader from "vite-svg-loader"

/** PWA 主题色（与 logo 圆形底色、Element Plus 默认主色一致） */
const PWA_THEME_COLOR = "#409eff"

/** PWA 背景色（与页面默认背景一致） */
const PWA_BACKGROUND_COLOR = "#ffffff"

/** 转义正则特殊字符（拼接 VITE_BASE_URL 主机匹配规则用） */
function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

// Configuring Vite: https://cn.vite.dev/config
export default defineConfig(({ mode }) => {
  const { VITE_APP_TITLE, VITE_BASE_URL, VITE_PUBLIC_PATH } = loadEnv(mode, process.cwd(), "") as ImportMetaEnv
  // 构建基础路径（生产 .env.production 为 /web/，默认 /）：manifest 的 start_url/scope 与离线页回退都以此为前缀，
  // 保证产物落在 Service Worker 作用域内（生产得到 /web/dashboard、/web/、/web/offline.html）
  const publicPath = VITE_PUBLIC_PATH || "/"
  // 接口请求的 network-only 匹配规则：/v1/**、/api/** 路径，以及 VITE_BASE_URL 指向的主机（含端口），保证任何接口响应都不进缓存
  const apiUrlPattern = new RegExp(
    VITE_BASE_URL ? `^(?:${escapeRegExp(VITE_BASE_URL)}|.*\\/(?:api|v1)\\/)` : "^.*\\/(?:api|v1)\\/"
  )
  return {
    // 开发或打包构建时用到的公共基础路径
    base: VITE_PUBLIC_PATH,
    resolve: {
      alias: {
        // @ 符号指向 src 目录
        "@": resolve(__dirname, "src"),
        // @@ 符号指向 src/common 通用目录
        "@@": resolve(__dirname, "src/common")
      }
    },
    // 开发环境服务器配置
    server: {
      // 是否监听所有地址
      host: true,
      // 端口号
      port: 3333,
      // 端口被占用时，是否直接退出
      strictPort: false,
      // 是否自动打开浏览器
      open: true,
      // 反向代理
      proxy: {
        "/api/v1": {
          target: "https://apifoxmock.com/m1/2930465-2145633-default",
          // 是否为 WebSocket
          ws: false,
          // 是否允许跨域
          changeOrigin: true
        }
      },
      // 是否允许跨域
      cors: true,
      // 预热常用文件，提高初始页面加载速度
      warmup: {
        clientFiles: [
          "./src/layouts/**/*.*",
          "./src/pinia/**/*.*",
          "./src/router/**/*.*"
        ]
      }
    },
    // 构建配置
    build: {
      // 自定义底层的 Rollup 打包配置
      rollupOptions: {
        output: {
          /**
           * @name 分块策略
           * @description 1. 注意这些包名必须存在，否则打包会报错
           * @description 2. 如果你不想自定义 chunk 分割策略，可以直接移除这段配置
           */
          manualChunks: {
            vue: ["vue", "vue-router", "pinia"],
            element: ["element-plus", "@element-plus/icons-vue"],
            vxe: ["vxe-table"]
          }
        }
      },
      // 是否开启 gzip 压缩大小报告，禁用时能略微提高构建性能
      reportCompressedSize: false,
      // 单个 chunk 文件的大小超过 2048kB 时发出警告
      chunkSizeWarningLimit: 2048
    },
    // 混淆器
    esbuild:
      mode === "development"
        ? undefined
        : {
            // 打包构建时移除 console.log
            pure: ["console.log"],
            // 打包构建时移除 debugger
            drop: ["debugger"],
            // 打包构建时移除所有注释
            legalComments: "none"
          },
    // 依赖预构建
    optimizeDeps: {
      include: ["element-plus/es/components/*/style/css"]
    },
    // CSS 相关配置
    css: {
      // 线程中运行 CSS 预处理器
      preprocessorMaxWorkers: true
    },
    // 插件配置
    plugins: [
      vue(),
      // 支持将 SVG 文件导入为 Vue 组件
      svgLoader({
        defaultImport: "url",
        svgoConfig: {
          plugins: [
            {
              name: "preset-default",
              params: {
                overrides: {
                  // @see https://github.com/svg/svgo/issues/1128
                  removeViewBox: false
                }
              }
            }
          ]
        }
      }),
      // 自动生成 SvgIcon 组件和 SVG 雪碧图
      SvgComponent({
        iconDir: [resolve(__dirname, "src/common/assets/icons")],
        preserveColor: resolve(__dirname, "src/common/assets/icons/preserve-color"),
        dts: true,
        dtsDir: resolve(__dirname, "types/auto")
      }),
      // 原子化 CSS
      UnoCSS(),
      // 自动按需导入 API
      AutoImport({
        imports: ["vue", "vue-router", "pinia"],
        dts: "types/auto/auto-imports.d.ts",
        resolvers: [ElementPlusResolver({ importStyle: false })]
      }),
      // 自动按需导入组件
      Components({
        dts: "types/auto/components.d.ts",
        resolvers: [ElementPlusResolver({ importStyle: false })]
      }),
      // 为项目开启 MCP Server
      ViteMcp(),
      // PWA：生成 manifest 与 Service Worker（应用壳/静态资源预缓存，接口一律 network-only）
      VitePWA({
        // 新版本就绪后通过 registerSW 的 needRefresh 提示用户刷新
        registerType: "prompt",
        // 注册逻辑集中在 src/main.ts（仅 HTTPS/localhost 的生产环境注册）
        injectRegister: false,
        // 开发环境不注册 Service Worker，pnpm dev 下按普通网页运行
        devOptions: {
          enabled: false
        },
        // 图标等静态资源由 globPatterns 统一纳入预缓存，避免与 manifest 图标重复登记
        includeManifestIcons: false,
        manifest: {
          name: VITE_APP_TITLE || "Admin",
          short_name: VITE_APP_TITLE || "Admin",
          description: "移动端管理后台",
          lang: "zh-CN",
          start_url: `${publicPath}dashboard`,
          scope: publicPath,
          display: "standalone",
          theme_color: PWA_THEME_COLOR,
          background_color: PWA_BACKGROUND_COLOR,
          icons: [
            {
              src: "pwa/icon-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any"
            },
            {
              src: "pwa/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any maskable"
            }
          ]
        },
        workbox: {
          // 应用壳（index.html）与静态资源预缓存，命中预缓存直接返回（cache-first）
          globPatterns: ["**/*.{html,js,css,svg,png,ico,woff,woff2}"],
          // 不使用 navigateFallback，改由下方 runtimeCaching 的导航规则在失败时回退离线页
          navigateFallback: undefined,
          runtimeCaching: [
            {
              // 导航请求优先走网络（3 秒超时），网络不可用且无缓存时回退到预缓存的离线页
              urlPattern: ({ request }: { request: Request }) => request.mode === "navigate",
              handler: "NetworkFirst",
              options: {
                cacheName: "pwa-navigation",
                networkTimeoutSeconds: 3,
                precacheFallback: {
                  // 显式带上基础路径：生产回退到 /web/offline.html（预缓存条目解析到同一 URL）
                  fallbackURL: `${publicPath}offline.html`
                }
              }
            },
            {
              // 接口请求一律 network-only：不写入任何缓存，断网时直接失败交由页面失败态处理
              urlPattern: apiUrlPattern,
              handler: "NetworkOnly"
            }
          ]
        }
      })
    ],
    // Configuring Vitest: https://cn.vitest.dev/config
    test: {
      include: ["tests/**/*.test.{ts,js}"],
      environment: "happy-dom",
      server: {
        deps: {
          inline: ["element-plus"]
        }
      }
    }
  }
})
