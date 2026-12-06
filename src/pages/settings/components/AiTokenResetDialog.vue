<script lang="ts" setup>
import { useDevice } from "@@/composables/useDevice"

/**
 * 重置 AI 服务账户 Token 的二次确认弹窗（移动端专用）
 * - 入口：系统设置页「重置 Token」；桌面端仍使用 ElMessageBox.confirm，保持原有交互
 * - 职责：只负责危险操作二次确认并 emit("confirm")，重置请求与状态由 AiAccountCard 处理
 * - 移动端：全屏展示、说明可滚动、按钮全宽等分、触摸目标 ≥44px（ElMessageBox 无法全屏，故单独成组件）
 */
const props = withDefaults(defineProps<{
  /** 重置请求进行中：确认按钮 loading，且禁止重复点击 */
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{
  /** 用户确认重置（请求进行中的重复点击已被内部拦截） */
  confirm: []
}>()

const visible = defineModel<boolean>({ required: true })

const { isMobile } = useDevice()

/** 确认：请求中直接忽略；成功后由父组件关闭弹窗，失败保留以便重试 */
function handleConfirm() {
  if (props.loading) {
    return
  }
  emit("confirm")
}
</script>

<template>
  <el-dialog
    v-model="visible"
    title="重置 AI 服务账户 Token"
    :width="isMobile ? '100%' : '480px'"
    :fullscreen="isMobile"
    :close-on-click-modal="false"
    class="token-reset-dialog"
  >
    <div class="confirm-body">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="重置后旧 token 会立即失效"
        description="正在使用的常驻 AI 进程与各 skill 环境都需要手动换成新 token，请确认已完成切换准备。"
      />
      <p class="confirm-text">
        是否继续重置？新 token 仅在重置成功后明文展示一次，请及时复制保存。
      </p>
    </div>
    <template #footer>
      <div class="dialog-footer">
        <el-button :disabled="props.loading" @click="visible = false">
          取消
        </el-button>
        <el-button type="danger" :loading="props.loading" @click="handleConfirm">
          确认重置
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style lang="scss" scoped>
.confirm-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.confirm-text {
  margin: 0;
  color: var(--el-text-color-regular);
  font-size: 14px;
  line-height: 1.6;
}
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  .el-button {
    margin-left: 0;
  }
}

// 全屏弹窗（移动端）：头部与底部固定，仅说明主体滚动，确认按钮始终可见
:global(.token-reset-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.token-reset-dialog.is-fullscreen .el-dialog__header),
:global(.token-reset-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.token-reset-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

// 移动端（<992px）：按钮全宽等分，触摸目标 ≥44px
@media (max-width: 991px) {
  .dialog-footer .el-button {
    flex: 1;
    min-height: 44px;
  }
}
</style>
