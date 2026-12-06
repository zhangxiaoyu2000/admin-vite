<script lang="ts" setup>
import type { Component } from "vue"
import { useDevice } from "@@/composables/useDevice"
import { ChatDotRound, Folder, HomeFilled, User } from "@element-plus/icons-vue"

/**
 * 移动端底部导航 TabBar
 * - 仅移动端（isMobile）渲染，固定在页面底部，适配 iPhone 底部安全区
 * - 四项入口为前端固定路由：首页 /dashboard、项目 /projects、消息 /message、我的 /mine
 * - 选中态：首页按路径精确匹配，其余按路径前缀匹配（如 /projects/:id、/message/:id）
 * - 「我的」页面由 #78 交付，本组件只提供入口，不做占位页
 */
interface TabItem {
  label: string
  path: string
  icon: Component
  exact?: boolean
}

const tabs: TabItem[] = [
  { label: "首页", path: "/dashboard", icon: HomeFilled, exact: true },
  { label: "项目", path: "/projects", icon: Folder },
  { label: "消息", path: "/message", icon: ChatDotRound },
  { label: "我的", path: "/mine", icon: User }
]

const route = useRoute()

const router = useRouter()

const { isMobile } = useDevice()

/** 判断 Tab 是否为当前激活项：首页精确匹配，其余匹配自身或子路由 */
function isActive(tab: TabItem) {
  if (tab.exact) {
    return route.path === tab.path
  }
  return route.path === tab.path || route.path.startsWith(`${tab.path}/`)
}

/** 点击切换 Tab：当前已激活时不重复跳转 */
function handleClick(tab: TabItem) {
  if (route.path !== tab.path) {
    router.push(tab.path)
  }
}
</script>

<template>
  <nav v-if="isMobile" class="app-tabbar">
    <button
      v-for="tab in tabs"
      :key="tab.path"
      type="button"
      class="tabbar-item"
      :class="{ active: isActive(tab) }"
      :aria-label="tab.label"
      @click="handleClick(tab)"
    >
      <el-icon :size="22">
        <component :is="tab.icon" />
      </el-icon>
      <span class="tabbar-label">{{ tab.label }}</span>
    </button>
  </nav>
</template>

<style lang="scss" scoped>
.app-tabbar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 1000;
  display: flex;
  align-items: stretch;
  box-sizing: content-box;
  height: var(--v3-tabbar-height, 50px);
  // 适配 iPhone 底部安全区，避免内容被 Home 指示条遮挡
  padding-bottom: env(safe-area-inset-bottom);
  background-color: var(--v3-header-bg-color);
  border-top: 1px solid var(--el-border-color-lighter);
  box-shadow: 0 -1px 4px rgb(0 0 0 / 6%);
  // 关闭移动端点击高亮闪烁
  -webkit-tap-highlight-color: transparent;
}

.tabbar-item {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 44px;
  padding: 4px 0;
  font-family: inherit;
  font-size: 11px;
  line-height: 1;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  background-color: transparent;
  border: none;
  outline: none;
  transition: color 0.2s;
  &.active {
    color: var(--el-color-primary);
  }
}

.tabbar-label {
  font-size: 11px;
}
</style>
