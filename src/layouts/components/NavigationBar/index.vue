<script lang="ts" setup>
import logo from "@@/assets/images/layouts/logo.png?url"
import Notify from "@@/components/Notify/index.vue"
import Screenfull from "@@/components/Screenfull/index.vue"
import SearchMenu from "@@/components/SearchMenu/index.vue"
import ThemeSwitch from "@@/components/ThemeSwitch/index.vue"
import { useDevice } from "@@/composables/useDevice"
import { useLayoutMode } from "@@/composables/useLayoutMode"
import { UserFilled } from "@element-plus/icons-vue"
import { useAppStore } from "@/pinia/stores/app"
import { useSettingsStore } from "@/pinia/stores/settings"
import { useUserStore } from "@/pinia/stores/user"
import { Breadcrumb, Hamburger, Sidebar } from "../index"

const { isMobile } = useDevice()

const { isTop } = useLayoutMode()

const appStore = useAppStore()

const userStore = useUserStore()

const settingsStore = useSettingsStore()

const { showNotify, showThemeSwitch, showScreenfull, showSearchMenu } = storeToRefs(settingsStore)

const appTitle = import.meta.env.VITE_APP_TITLE

/** 切换侧边栏 */
function toggleSidebar() {
  appStore.toggleSidebar(false)
}
</script>

<template>
  <div class="navigation-bar" :class="{ mobile: isMobile }">
    <Hamburger
      v-if="!isTop || isMobile"
      :is-active="appStore.sidebar.opened"
      class="hamburger"
      @toggle-click="toggleSidebar"
    />
    <!-- 移动端顶部仅保留 Logo 入口 -->
    <router-link v-if="isMobile" to="/" class="mobile-brand">
      <img :src="logo" class="mobile-brand-logo" alt="logo">
      <span v-if="appTitle" class="mobile-brand-title">{{ appTitle }}</span>
    </router-link>
    <Breadcrumb v-if="!isTop && !isMobile" class="breadcrumb" />
    <Sidebar v-if="isTop && !isMobile" class="sidebar" />
    <div class="right-menu">
      <SearchMenu v-if="showSearchMenu && !isMobile" class="right-menu-item" />
      <Screenfull v-if="showScreenfull && !isMobile" class="right-menu-item" />
      <ThemeSwitch v-if="showThemeSwitch && !isMobile" class="right-menu-item" />
      <Notify v-if="showNotify" class="right-menu-item" />
      <el-dropdown>
        <div class="right-menu-item user">
          <el-avatar :icon="UserFilled" :size="30" />
          <span>{{ userStore.username }}</span>
        </div>
        <template #dropdown>
          <el-dropdown-menu>
            <a target="_blank" href="https://github.com/un-pany/v3-admin-vite">
              <el-dropdown-item>GitHub</el-dropdown-item>
            </a>
            <a target="_blank" href="https://gitee.com/un-pany/v3-admin-vite">
              <el-dropdown-item>Gitee</el-dropdown-item>
            </a>
            <a target="_blank" href="https://atomgit.com/un-pany/v3-admin-vite">
              <el-dropdown-item>AtomGit</el-dropdown-item>
            </a>
            <el-dropdown-item divided @click="userStore.logout">
              退出登录
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.navigation-bar {
  height: var(--v3-navigationbar-height);
  overflow: hidden;
  color: var(--v3-navigationbar-text-color);
  display: flex;
  justify-content: space-between;
  .hamburger {
    display: flex;
    align-items: center;
    height: 100%;
    padding: 0 15px;
    cursor: pointer;
  }
  .breadcrumb {
    flex: 1;
    // 参考 Bootstrap 的响应式设计将宽度设置为 576
    @media screen and (max-width: 576px) {
      display: none;
    }
  }
  .sidebar {
    flex: 1;
    // 设置 min-width 是为了让 Sidebar 里的 el-menu 宽度自适应
    min-width: 0px;
    :deep(.el-menu) {
      background-color: transparent;
    }
    :deep(.el-sub-menu) {
      &.is-active {
        .el-sub-menu__title {
          color: var(--el-color-primary);
        }
      }
    }
  }
  .right-menu {
    margin-right: 10px;
    height: 100%;
    display: flex;
    align-items: center;
    &-item {
      height: 20px;
      margin: 0 10px;
      cursor: pointer;
      &:last-child {
        margin-left: 20px;
      }
    }
    .user {
      display: flex;
      align-items: center;
      .el-avatar {
        margin-right: 10px;
      }
      span {
        font-size: 16px;
      }
    }
  }
  // 移动端：仅保留 汉堡/Logo/铃铛/用户菜单，隐藏桌面辅助入口（已在模板中按 isMobile 控制）
  &.mobile {
    box-sizing: content-box;
    height: auto;
    min-height: var(--v3-navigationbar-height);
    // 避开刘海/状态栏
    padding-top: env(safe-area-inset-top);
    .hamburger {
      flex-shrink: 0;
      justify-content: center;
      width: 44px;
      min-height: 44px;
      padding: 0;
    }
    .mobile-brand {
      display: flex;
      flex: 1;
      gap: 8px;
      align-items: center;
      min-width: 0;
      padding: 0 4px;
      .mobile-brand-logo {
        flex-shrink: 0;
        width: 28px;
        height: 28px;
      }
      .mobile-brand-title {
        overflow: hidden;
        font-size: 15px;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
    .right-menu {
      flex-shrink: 0;
      margin-right: 4px;
      &-item {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 44px;
        height: 44px;
        margin: 0;
        &:last-child {
          margin-left: 0;
        }
      }
      .user {
        .el-avatar {
          margin-right: 0;
        }
        // 移动端窄屏隐藏用户名，仅保留头像
        span {
          display: none;
        }
      }
    }
  }
}
</style>
