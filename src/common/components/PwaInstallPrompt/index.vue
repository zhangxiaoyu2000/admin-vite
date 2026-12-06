<script lang="ts" setup>
import { usePwaInstall } from "@@/composables/usePwaInstall"

/**
 * PWA 安装提示组件
 * - 入口：「我的」页等需要「添加到主屏幕」引导的位置按需引入（不全局注册，不影响现有布局）
 * - 职责：浏览器提供安装事件时展示安装卡片，点击安装调用原生安装弹窗；关闭后记住选择不再展示
 * - 条件：只有 canInstall 且用户未关闭过提示才渲染，不支持 PWA 的浏览器不渲染任何内容
 * - 桌面/移动：不含断点判断，由调用方决定在 isMobile 或任意场景下使用
 */

interface Props {
  /** 标题文案 */
  title?: string
  /** 说明文案 */
  description?: string
  /** 安装按钮文案 */
  installText?: string
  /** 关闭按钮文案 */
  dismissText?: string
}

const {
  title = "安装到主屏幕",
  description = "添加后可像 App 一样从桌面直接打开",
  installText = "立即安装",
  dismissText = "暂不安装"
} = defineProps<Props>()

const emit = defineEmits<{
  installed: []
  dismiss: []
}>()

const { canInstall, isDismissed, promptInstall, dismissInstallPrompt } = usePwaInstall()

/** 安装事件可用且用户未关闭过提示时才展示 */
const visible = computed(() => canInstall.value && !isDismissed.value)

/** 安装弹窗处理中，防止重复点击 */
const installing = ref(false)

/** 图标跟随构建基础路径（生产部署在 /web/ 等子目录时仍能加载） */
const iconUrl = `${import.meta.env.BASE_URL}pwa/icon-192.png`

async function handleInstall() {
  if (installing.value) {
    return
  }
  installing.value = true
  try {
    const outcome = await promptInstall()
    if (outcome === "accepted") {
      emit("installed")
    }
  } finally {
    installing.value = false
  }
}

function handleDismiss() {
  dismissInstallPrompt()
  emit("dismiss")
}
</script>

<template>
  <div v-if="visible" class="pwa-install">
    <img class="pwa-install-icon" :src="iconUrl" alt="应用图标">
    <div class="pwa-install-content">
      <p class="pwa-install-title">
        {{ title }}
      </p>
      <p class="pwa-install-desc">
        {{ description }}
      </p>
    </div>
    <div class="pwa-install-actions">
      <el-button type="primary" :loading="installing" @click="handleInstall">
        {{ installText }}
      </el-button>
      <el-button text @click="handleDismiss">
        {{ dismissText }}
      </el-button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.pwa-install {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 10px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  flex-wrap: wrap;

  .pwa-install-icon {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    flex-shrink: 0;
  }

  .pwa-install-content {
    flex: 1;
    min-width: 160px;

    .pwa-install-title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--el-text-color-primary);
    }

    .pwa-install-desc {
      margin: 4px 0 0;
      font-size: 12px;
      line-height: 1.5;
      color: var(--el-text-color-secondary);
    }
  }

  .pwa-install-actions {
    display: flex;
    align-items: center;
    gap: 8px;

    // 移动端触摸目标不小于 44px
    :deep(.el-button) {
      min-height: 44px;
      padding: 0 16px;
    }
  }
}
</style>
