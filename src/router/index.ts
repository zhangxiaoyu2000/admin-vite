import type { RouteRecordRaw } from "vue-router"
import { createRouter } from "vue-router"
import { DASHBOARD_PATH, REDIRECT_PATH, routerConfig } from "@/router/config"
import { registerNavigationGuard } from "@/router/guard"
import { flatMultiLevelRoutes } from "./helper"

const Layouts = () => import("@/layouts/index.vue")

/**
 * @name 常驻路由
 * @description 除了 redirect/403/404/login 等隐藏页面，其他页面建议设置唯一的 Name 属性
 */
export const constantRoutes: RouteRecordRaw[] = [
  {
    path: REDIRECT_PATH,
    component: Layouts,
    meta: {
      hidden: true
    },
    children: [
      {
        path: ":path(.*)",
        component: () => import("@/pages/redirect/index.vue")
      }
    ]
  },
  {
    path: "/403",
    component: () => import("@/pages/error/403.vue"),
    meta: {
      hidden: true
    }
  },
  {
    path: "/404",
    component: () => import("@/pages/error/404.vue"),
    meta: {
      hidden: true
    },
    alias: "/:pathMatch(.*)*"
  },
  {
    path: "/login",
    component: () => import("@/pages/login/index.vue"),
    meta: {
      hidden: true
    }
  },
  {
    path: "/",
    component: Layouts,
    redirect: DASHBOARD_PATH,
    children: [
      {
        path: "dashboard",
        component: () => import("@/pages/dashboard/index.vue"),
        name: "Dashboard",
        meta: {
          title: "工作台",
          svgIcon: "dashboard",
          affix: true
        }
      },
      {
        // 消息中心：隐藏页面，仅从右上角消息按钮进入，不在侧栏展示
        path: "message",
        component: () => import("@/pages/message/index.vue"),
        name: "MessageCenter",
        meta: {
          title: "消息中心",
          hidden: true,
          elIcon: "Bell"
        }
      }
    ]
  }
]

/**
 * @name 动态路由
 * @description 用来放置有权限 (roles / permissions 属性) 的路由
 * @description 权限标识对应 JWT 中的 perms：status / analyze / events / config（admin 天然全权限）
 * @description 必须带有唯一的 Name 属性
 */
export const dynamicRoutes: RouteRecordRaw[] = [
  {
    path: "/monitor",
    component: Layouts,
    redirect: "/monitor/realtime",
    name: "Monitor",
    meta: {
      title: "监控中心",
      elIcon: "Odometer",
      alwaysShow: true,
      permissions: ["status"]
    },
    children: [
      {
        path: "realtime",
        component: () => import("@/pages/monitor/realtime/index.vue"),
        name: "RealtimeMonitor",
        meta: {
          title: "实时状态",
          permissions: ["status"],
          keepAlive: true
        }
      },
      {
        path: "analyze",
        component: () => import("@/pages/monitor/analyze/index.vue"),
        name: "AiAnalyze",
        meta: {
          title: "AI 智能分析",
          permissions: ["analyze"]
        }
      }
    ]
  },
  {
    path: "/app",
    component: Layouts,
    redirect: "/app/releases",
    name: "AppPublish",
    meta: {
      title: "应用发布",
      elIcon: "UploadFilled",
      alwaysShow: true,
      permissions: ["config"]
    },
    children: [
      {
        path: "releases",
        component: () => import("@/pages/app/releases/index.vue"),
        name: "AppReleases",
        meta: {
          title: "版本管理",
          permissions: ["config"]
        }
      }
    ]
  },
  {
    path: "/system",
    component: Layouts,
    redirect: "/system/users",
    name: "System",
    meta: {
      title: "系统管理",
      elIcon: "Setting",
      alwaysShow: true,
      permissions: ["config"]
    },
    children: [
      {
        path: "users",
        component: () => import("@/pages/system/users/index.vue"),
        name: "SystemUsers",
        meta: {
          title: "用户与角色",
          permissions: ["config"]
        }
      },
      {
        path: "config",
        component: () => import("@/pages/system/config/index.vue"),
        name: "SystemConfig",
        meta: {
          title: "运行配置",
          permissions: ["config"]
        }
      },
      {
        path: "blacklist",
        component: () => import("@/pages/system/blacklist/index.vue"),
        name: "SystemBlacklist",
        meta: {
          title: "IP 黑名单",
          permissions: ["config"]
        }
      }
    ]
  }
]

/** 路由实例 */
export const router = createRouter({
  history: routerConfig.history,
  routes: routerConfig.thirdLevelRouteCache ? flatMultiLevelRoutes(constantRoutes) : constantRoutes
})

/** 重置路由 */
export function resetRouter() {
  try {
    // 注意：所有动态路由路由必须带有 Name 属性，否则可能会不能完全重置干净
    router.getRoutes().forEach((route) => {
      const { name, meta } = route
      if (name && (meta.roles?.length || meta.permissions?.length)) {
        router.hasRoute(name) && router.removeRoute(name)
      }
    })
  } catch {
    // 强制刷新浏览器也行，只是交互体验不是很好
    location.reload()
  }
}

// 注册路由导航守卫
registerNavigationGuard(router)
