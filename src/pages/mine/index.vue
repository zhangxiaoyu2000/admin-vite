<script lang="ts" setup>
import { usePwaInstall } from "@@/composables/usePwaInstall"
import { Download, Key, Odometer, Setting, SwitchButton, User, UserFilled } from "@element-plus/icons-vue"
import { useUserStore } from "@/pinia/stores/user"
import MineEntry from "./components/MineEntry.vue"

/**
 * 「我的」聚合页（隐藏路由 /mine，仅移动端从底部 TabBar 进入）
 * - 入口：移动端 TabBar「我的」；桌面端不展示该入口（路由保留但隐藏，由路由表登记）
 * - 内容：用户信息（头像/用户名/角色，只读 useUserStore）、设置、实时监测、
 *   系统管理（用户/角色/权限，要求 config 权限）、「安装到桌面」、退出登录
 * - 只读：用户信息与权限全部来自登录态 useUserStore，不额外请求接口；
 *   安装能力读取 usePwaInstall 的共享状态，事件在应用启动阶段已由 setupPwaInstall() 绑定
 * - 移动端：单列卡片堆叠，触摸目标 ≥44px；底部安全区由布局为 TabBar 预留的空间负责，本页不重复留白
 */
const userStore = useUserStore()

const { canInstall, isInstalled, isDismissed, promptInstall } = usePwaInstall()

/** 头像占位字符：取用户名首字符，无用户名时退回「我」 */
const avatarText = computed(() => (userStore.username || "我").slice(0, 1).toUpperCase())

/** 系统管理分组：与路由 meta.permissions 一致，用户/角色/权限三页均要求 config 权限 */
const canManageSystem = computed(() => userStore.permissions.includes("config"))

/** 安装入口：已安装或浏览器未提供安装事件时隐藏；用户关闭过自动提示不影响本页手动安装入口 */
const showInstall = computed(() => canInstall.value && !isInstalled.value)

/** 安装说明：关闭过自动提示时换成可手动安装的提示 */
const installDesc = computed(() => (isDismissed.value ? "已收起自动提示，可在此手动安装" : "添加后可从桌面图标直接打开"))

/** 安装弹窗处理中，防止重复点击 */
const installing = ref(false)

async function handleInstall() {
  if (installing.value) {
    return
  }
  installing.value = true
  try {
    const outcome = await promptInstall()
    if (outcome === "accepted") {
      ElMessage.success("已提交安装，请按浏览器提示完成")
    } else if (outcome === "dismissed") {
      ElMessage.info("已取消安装")
    } else {
      // 事件一次性或已被消费：引导用户改用浏览器菜单安装
      ElMessage.warning("当前环境暂不支持一键安装，可通过浏览器菜单「添加到主屏幕」")
    }
  } catch {
    // 原生安装弹窗抛错（事件已失效等）：提示用户改用浏览器菜单重试
    ElMessage.error("安装未完成，请稍后重试或通过浏览器菜单添加")
  } finally {
    installing.value = false
  }
}

function handleLogout() {
  ElMessageBox.confirm("退出后需要重新登录，确定退出吗？", "退出登录", {
    type: "warning",
    confirmButtonText: "退出",
    cancelButtonText: "取消"
  })
    .then(() => {
      userStore.logout()
    })
    .catch(() => {
      // 取消确认框：留在本页，不做任何处理
    })
}
</script>

<template>
  <div class="app-container mine-page">
    <!-- 用户信息区：只读登录态 -->
    <section class="profile">
      <el-avatar :size="56" class="profile-avatar">
        {{ avatarText }}
      </el-avatar>
      <div class="profile-info">
        <div class="profile-name">
          {{ userStore.username || "未登录" }}
        </div>
        <div class="profile-roles">
          <el-tag v-for="role in userStore.roles" :key="role" size="small" effect="plain">
            {{ role }}
          </el-tag>
          <span v-if="!userStore.roles.length" class="profile-empty">暂无角色</span>
        </div>
      </div>
    </section>

    <section class="group">
      <h3 class="group-title">
        常用功能
      </h3>
      <div class="group-card">
        <MineEntry :icon="Setting" title="设置" desc="系统参数与偏好设置" path="/settings" />
        <MineEntry :icon="Odometer" title="实时监测" desc="服务器状态与告警（SSE 每 5 秒推送）" path="/monitor/realtime" />
      </div>
    </section>

    <!-- 系统管理：无 config 权限时整组隐藏，避免进入 403/404 -->
    <section v-if="canManageSystem" class="group">
      <h3 class="group-title">
        系统管理
      </h3>
      <div class="group-card">
        <MineEntry :icon="User" title="用户管理" desc="账号与角色分配" path="/system/user-mgmt" />
        <MineEntry :icon="UserFilled" title="角色管理" desc="角色定义与权限绑定" path="/system/role-mgmt" />
        <MineEntry :icon="Key" title="权限管理" desc="权限标识与分配" path="/system/perm-mgmt" />
      </div>
    </section>

    <!-- 安装到桌面：已安装或不支持安装时隐藏；关闭过自动提示仍保留入口 -->
    <section v-if="showInstall" class="group">
      <h3 class="group-title">
        应用
      </h3>
      <div class="group-card">
        <MineEntry
          :icon="Download"
          title="安装到桌面"
          :desc="installDesc"
          :extra="installing ? '处理中' : undefined"
          :disabled="installing"
          @select="handleInstall"
        />
      </div>
    </section>

    <el-button class="logout-btn" type="danger" plain :icon="SwitchButton" @click="handleLogout">
      退出登录
    </el-button>
  </div>
</template>

<style lang="scss" scoped>
.mine-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.profile {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 16px;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-8);

  .profile-avatar {
    flex-shrink: 0;
    font-size: 22px;
    font-weight: 600;
    background: var(--el-color-primary);
  }

  .profile-info {
    flex: 1;
    min-width: 0;
  }

  .profile-name {
    font-size: 18px;
    font-weight: 600;
    line-height: 1.4;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .profile-roles {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }

  .profile-empty {
    font-size: 12px;
    line-height: 20px;
    color: var(--el-text-color-secondary);
  }
}

.group-title {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}

.group-card {
  overflow: hidden;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
}

.logout-btn {
  width: 100%;
  min-height: 44px;
  margin-top: 4px;
}

// 移动端：收紧左右留白，把宽度留给入口文案
@media (max-width: 991px) {
  .mine-page {
    padding: 16px 12px;
  }
}
</style>
