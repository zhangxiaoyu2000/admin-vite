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
      },
      {
        // 消息详情：隐藏页面，仅从消息中心/消息下拉进入，不在侧栏展示
        path: "message/:id",
        component: () => import("@/pages/message/detail.vue"),
        name: "MessageDetail",
        meta: {
          title: "消息详情",
          hidden: true
        }
      },
      {
        // 项目详情（CD 面板）：隐藏页面，仅从项目目录页点击项目进入，不在侧栏展示
        path: "projects/:id",
        component: () => import("@/pages/projects/detail.vue"),
        name: "ProjectDetail",
        meta: {
          title: "项目详情",
          hidden: true
        }
      },
      {
        // 「我的」聚合页：移动端底部 TabBar 入口；桌面端不展示（隐藏路由）
        path: "mine",
        component: () => import("@/pages/mine/index.vue"),
        name: "Mine",
        meta: {
          title: "我的",
          hidden: true
        }
      }
    ]
  }
]

/**
 * @name 动态路由
 * @description 用来放置有权限 (roles / permissions 属性) 的路由
 * @description 权限标识对应契约 v2 权限点：status / config / settings 等（admin 天然全权限）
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
      permissions: ["status", "events:view"]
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
        path: "event-center",
        component: () => import("@/pages/monitor/event-center/index.vue"),
        name: "EventCenter",
        meta: {
          title: "事件中心",
          permissions: ["events:view"],
          roles: ["admin"]
        }
      }
    ]
  },
  {
    path: "/projects",
    component: Layouts,
    name: "Projects",
    meta: {
      title: "项目管理",
      elIcon: "Folder",
      permissions: ["cd:manage"]
    },
    children: [
      {
        path: "",
        component: () => import("@/pages/projects/index.vue"),
        name: "ProjectsIndex",
        meta: {
          title: "项目管理",
          elIcon: "Folder",
          permissions: ["cd:manage"]
        }
      }
    ]
  },
  {
    path: "/skills",
    component: Layouts,
    name: "Skills",
    meta: {
      title: "技能市场",
      elIcon: "Shop",
      permissions: ["skills"]
    },
    children: [
      {
        path: "",
        component: () => import("@/pages/skills/index.vue"),
        name: "SkillsMarket",
        meta: {
          title: "技能市场",
          elIcon: "Shop",
          permissions: ["skills"]
        }
      }
    ]
  },
  {
    path: "/system",
    component: Layouts,
    redirect: "/system/user-mgmt",
    name: "System",
    meta: {
      title: "系统管理",
      elIcon: "Setting",
      alwaysShow: true,
      permissions: ["config", "hosts", "audit:view"]
    },
    children: [
      {
        path: "user-mgmt",
        component: () => import("@/pages/system/user-mgmt/index.vue"),
        name: "SystemUserMgmt",
        meta: {
          title: "用户管理",
          permissions: ["config"]
        }
      },
      {
        path: "role-mgmt",
        component: () => import("@/pages/system/role-mgmt/index.vue"),
        name: "SystemRoleMgmt",
        meta: {
          title: "角色管理",
          permissions: ["config"]
        }
      },
      {
        path: "perm-mgmt",
        component: () => import("@/pages/system/perm-mgmt/index.vue"),
        name: "SystemPermMgmt",
        meta: {
          title: "权限管理",
          permissions: ["config"]
        }
      },
      {
        path: "host-mgmt",
        component: () => import("@/pages/system/host-mgmt/index.vue"),
        name: "SystemHostMgmt",
        meta: {
          title: "主机管理",
          permissions: ["hosts"]
        }
      },
      {
        path: "audit-logs",
        component: () => import("@/pages/system/audit-logs/index.vue"),
        name: "SystemAuditLogs",
        meta: {
          title: "审计日志",
          permissions: ["audit:view"],
          roles: ["admin"]
        }
      }
    ]
  },
  {
    path: "/settings",
    component: Layouts,
    redirect: "/settings/ai-account",
    name: "Settings",
    meta: {
      title: "系统设置",
      elIcon: "Tools",
      alwaysShow: true,
      permissions: ["settings"]
    },
    children: [
      {
        path: "ai-account",
        component: () => import("@/pages/settings/ai-account/index.vue"),
        name: "SettingsAiAccount",
        meta: {
          title: "AI 服务账户",
          permissions: ["settings"]
        }
      },
      {
        path: "llm",
        component: () => import("@/pages/settings/llm/index.vue"),
        name: "SettingsLlm",
        meta: {
          title: "LLM 网关设置",
          permissions: ["settings"]
        }
      },
      {
        path: "platform",
        component: () => import("@/pages/settings/platform/index.vue"),
        name: "SettingsPlatform",
        meta: {
          title: "平台设置",
          permissions: ["settings"]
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
