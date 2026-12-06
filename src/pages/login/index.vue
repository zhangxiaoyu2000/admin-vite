<script lang="ts" setup>
/**
 * 登录页
 * 入口：/login（未登录访问受保护页面时由路由守卫重定向至此）
 * 桌面端：居中卡片 + Owl 装饰（密码框聚焦时捂眼），保持原有视觉与交互
 * 移动端（<992px）：隐藏 Owl，表单全宽并留安全边距，输入框/按钮触摸高度 ≥44px，
 *                  容器按动态视口高度（dvh）滚动，避免软键盘弹出时页面跳动
 */
import type { FormRules } from "element-plus"
import type { LoginRequestData } from "./apis/type"
import ThemeSwitch from "@@/components/ThemeSwitch/index.vue"
import { Lock, User } from "@element-plus/icons-vue"
import { useSettingsStore } from "@/pinia/stores/settings"
import { useUserStore } from "@/pinia/stores/user"
import { loginApi } from "./apis"
import Owl from "./components/Owl.vue"
import { useFocus } from "./composables/useFocus"

const route = useRoute()

const router = useRouter()

const userStore = useUserStore()

const settingsStore = useSettingsStore()

const { isFocus, handleBlur, handleFocus } = useFocus()

/** 登录表单元素的引用 */
const loginFormRef = useTemplateRef("loginFormRef")

/** 登录按钮 Loading */
const loading = ref(false)

/** 登录表单数据 */
const loginFormData: LoginRequestData = reactive({
  username: "admin",
  password: ""
})

/** 登录表单校验规则 */
const loginFormRules: FormRules = {
  username: [
    { required: true, message: "请输入用户名", trigger: "blur" }
  ],
  password: [
    { required: true, message: "请输入密码", trigger: "blur" }
  ]
}

/** 登录 */
function handleLogin() {
  loginFormRef.value?.validate((valid) => {
    if (!valid) {
      ElMessage.error("表单校验不通过")
      return
    }
    loading.value = true
    loginApi(loginFormData).then((data) => {
      userStore.setToken(data.access_token)
      router.push(route.query.redirect ? decodeURIComponent(route.query.redirect as string) : "/")
    }).catch(() => {
      loginFormData.password = ""
    }).finally(() => {
      loading.value = false
    })
  })
}
</script>

<template>
  <div class="login-container">
    <ThemeSwitch v-if="settingsStore.showThemeSwitch" class="theme-switch" />
    <Owl :close-eyes="isFocus" />
    <div class="login-card">
      <div class="content">
        <el-form ref="loginFormRef" :model="loginFormData" :rules="loginFormRules" @keyup.enter="handleLogin">
          <el-form-item prop="username">
            <el-input
              v-model.trim="loginFormData.username"
              placeholder="用户名"
              type="text"
              tabindex="1"
              :prefix-icon="User"
              size="large"
            />
          </el-form-item>
          <el-form-item prop="password">
            <el-input
              v-model.trim="loginFormData.password"
              placeholder="密码"
              type="password"
              tabindex="2"
              :prefix-icon="Lock"
              size="large"
              show-password
              @blur="handleBlur"
              @focus="handleFocus"
            />
          </el-form-item>
          <el-button :loading="loading" type="primary" size="large" @click.prevent="handleLogin">
            登 录
          </el-button>
        </el-form>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.login-container {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  width: 100%;
  min-height: 100%;
  .theme-switch {
    position: fixed;
    top: 5%;
    right: 5%;
    cursor: pointer;
  }
  .login-card {
    width: 480px;
    max-width: 90%;
    border-radius: 20px;
    box-shadow: 0 0 10px #dcdfe6;
    background-color: var(--el-bg-color);
    overflow: hidden;
    .content {
      padding: 40px 50px 50px 50px;
      :deep(.el-input-group__append) {
        padding: 0;
        overflow: hidden;
        .el-image {
          width: 100px;
          height: 40px;
          border-left: 0px;
          user-select: none;
          cursor: pointer;
          text-align: center;
        }
      }
      .el-button {
        width: 100%;
        margin-top: 10px;
      }
    }
  }
  // 移动端：断点与 useResize 一致（<992px），桌面端不受影响
  @media (max-width: 991px) {
    // 用动态视口高度而非 100vh：地址栏/软键盘导致视口变化时不会硬撑出跳动
    height: 100%;
    height: 100dvh;
    min-height: 100dvh;
    justify-content: flex-start;
    padding: 72px 20px 32px;
    padding: calc(env(safe-area-inset-top, 0px) + 72px) max(20px, env(safe-area-inset-right, 0px))
      calc(env(safe-area-inset-bottom, 0px) + 32px) max(20px, env(safe-area-inset-left, 0px));
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    scroll-padding-bottom: 24px;
    .theme-switch {
      top: calc(env(safe-area-inset-top) + 12px);
      right: 16px;
    }
    // 装饰图形会挤压/遮挡小屏表单，移动端直接隐藏
    .owl {
      display: none;
    }
    .login-card {
      width: 100%;
      max-width: 100%;
      border-radius: 16px;
      .content {
        padding: 28px 20px 24px;
        :deep(.el-form-item) {
          margin-bottom: 22px;
          // 聚焦时滚动到可见区域，避免被软键盘遮挡
          scroll-margin-bottom: 24px;
        }
        // 触摸目标 ≥44px
        :deep(.el-input) {
          height: 46px;
        }
        :deep(.el-input__wrapper) {
          min-height: 46px;
        }
        // 16px 可避免 iOS 聚焦时自动放大页面（表现为页面跳动）
        :deep(.el-input__inner) {
          font-size: 16px;
        }
        .el-button {
          min-height: 46px;
          margin-top: 14px;
          font-size: 16px;
        }
      }
    }
  }
}
</style>
