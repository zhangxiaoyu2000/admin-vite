<script lang="ts" setup>
import type { FormInstance, FormRules } from "element-plus"
import { useDevice } from "@@/composables/useDevice"

/**
 * 项目目录页的文件夹命名弹窗（新建 / 重命名）
 * - 入口：移动端目录页；桌面端仍使用 ElMessageBox.prompt，保持原有交互
 * - 职责：只负责收集文件夹名称并 emit("confirm", name)，创建/重命名请求与刷新由目录页处理
 * - 移动端：全屏展示、输入框全宽、按钮触摸目标 ≥44px（ElMessageBox 无法全屏，故单独成组件）
 */
const props = withDefaults(defineProps<{
  /** 弹窗用途：create 新建 / rename 重命名 */
  mode: "create" | "rename"
  /** 重命名时的初始名称（新建时忽略） */
  initialName?: string
}>(), {
  initialName: ""
})

const emit = defineEmits<{
  /** 用户确认名称（已 trim 且非空） */
  confirm: [name: string]
}>()

const visible = defineModel<boolean>({ required: true })

const { isMobile } = useDevice()

const formRef = ref<FormInstance>()

const form = reactive({ name: "" })

const title = computed(() => (props.mode === "rename" ? "重命名文件夹" : "新建文件夹"))

const rules: FormRules = {
  name: [
    { required: true, message: "请输入文件夹名称", trigger: "blur" }
  ]
}

// 打开时回填初始名称（重命名）并清理上一次校验提示
watch(visible, (open) => {
  if (!open) {
    return
  }
  form.name = props.mode === "rename" ? props.initialName : ""
  nextTick(() => formRef.value?.clearValidate())
})

/** 确认：校验通过后关闭弹窗并上抛名称，具体请求由目录页处理 */
async function handleConfirm() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const name = form.name.trim()
  if (!name) {
    return
  }
  visible.value = false
  emit("confirm", name)
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    :width="isMobile ? '100%' : '420px'"
    :fullscreen="isMobile"
    :close-on-click-modal="false"
    class="project-folder-dialog"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      :label-width="isMobile ? undefined : '80px'"
      :label-position="isMobile ? 'top' : 'right'"
      @submit.prevent
    >
      <el-form-item label="名称" prop="name">
        <el-input
          v-model="form.name"
          clearable
          placeholder="请输入文件夹名称，如：平台服务"
          @keyup.enter="handleConfirm"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="dialog-footer">
        <el-button @click="visible = false">
          取消
        </el-button>
        <el-button type="primary" @click="handleConfirm">
          确定
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style lang="scss" scoped>
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  .el-button {
    margin-left: 0;
  }
}

// 全屏弹窗（移动端）：头部与底部固定，仅表单主体滚动，提交按钮始终可见
:global(.project-folder-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.project-folder-dialog.is-fullscreen .el-dialog__header),
:global(.project-folder-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.project-folder-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

// 移动端（<992px）：按钮等分全宽，触摸目标 ≥44px
@media (max-width: 991px) {
  .dialog-footer .el-button {
    flex: 1;
    min-height: 44px;
  }
}
</style>
