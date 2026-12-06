<script lang="ts" setup>
import type { CreateHookRequestData, HookItem, UpdateHookRequestData } from "@@/apis/cd/type"
import type { FormInstance, FormRules } from "element-plus"
import { createHookApi, updateHookApi } from "@@/apis/cd"
import { useDevice } from "@@/composables/useDevice"

/**
 * 创建/编辑钩子弹窗（项目详情页 #40 的页面私有子组件，不建路由）
 * - 权威字段：name（服务标识，项目内唯一）/ container_name（同服务器维度全局唯一）/ registry / tag，均必填
 * - 扩展项：config_extra（可选 YAML，仅 ports/env/health_check/restart，标准见契约「扩展字段标准」，
 *   文本框 placeholder 给出模板；后端按 schema 校验，类型不符 400 由拦截器弹 detail）
 * - 编辑模式回显现有值；config_extra 提交空串=清空扩展配置
 * - 提交成功后 emit("success")，由详情页刷新钩子列表
 * - 移动端（<992px，useDevice().isMobile）：弹窗全屏、标签置顶、YAML 多行等宽输入、底部按钮等分全宽；
 *   桌面端保持 560px 居中弹窗与右对齐标签
 */

interface Props {
  /** 当前项目 ID（创建钩子归属该项目） */
  projectId: number
  /** 弹窗模式：create 新建 / edit 编辑 */
  mode: "create" | "edit"
  /** 编辑时的钩子数据；创建模式忽略 */
  hook?: HookItem | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /** 提交成功（创建/编辑均触发），详情页据此刷新钩子列表 */
  success: []
}>()

/** 弹窗可见性（v-model） */
const visible = defineModel<boolean>({ required: true })

/** 设备判定：移动端全屏弹窗 + 标签置顶，桌面端保持原样 */
const { isMobile } = useDevice()

const isEdit = computed(() => props.mode === "edit")

const title = computed(() => (isEdit.value ? "编辑钩子" : "创建钩子"))

const formRef = ref<FormInstance>()

const submitting = ref(false)

const form = reactive({
  name: "",
  container_name: "",
  registry: "",
  tag: "",
  config_extra: ""
})

const rules: FormRules = {
  name: [{ required: true, message: "请输入服务标识（项目内唯一，如 frontend/backend）", trigger: "blur" }],
  container_name: [{ required: true, message: "请输入容器名（同一目标服务器维度全局唯一）", trigger: "blur" }],
  registry: [{ required: true, message: "请输入镜像仓库地址", trigger: "blur" }],
  tag: [{ required: true, message: "请输入默认拉取版本", trigger: "blur" }]
}

// 扩展配置模板（契约「扩展字段标准」），创建时作为 placeholder 引导填写
const CONFIG_EXTRA_PLACEHOLDER = `ports: ["8080:8080"]
env: { KEY: value }
health_check:
  cmd: "curl -f http://localhost:8080/health"
  interval: 30
restart: unless-stopped`

// 打开弹窗时初始化表单：编辑回显现有值，创建清空
watch(visible, (val) => {
  if (!val) return
  form.name = isEdit.value ? props.hook?.name ?? "" : ""
  form.container_name = isEdit.value ? props.hook?.container_name ?? "" : ""
  form.registry = isEdit.value ? props.hook?.registry ?? "" : ""
  form.tag = isEdit.value ? props.hook?.tag ?? "" : ""
  form.config_extra = isEdit.value ? props.hook?.config_extra ?? "" : ""
  formRef.value?.clearValidate()
})

/** 提交：创建/编辑复用同一表单，组件内组表单为权威数据源 */
async function onSubmit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  submitting.value = true
  try {
    // 权威字段必填 + config_extra 可选（创建时空值不提交，编辑时空值提交即清空）
    if (isEdit.value && props.hook) {
      const data: UpdateHookRequestData = {
        name: form.name.trim(),
        container_name: form.container_name.trim(),
        registry: form.registry.trim(),
        tag: form.tag.trim(),
        config_extra: form.config_extra
      }
      await updateHookApi(props.hook.id, data)
      ElMessage.success("保存成功")
    } else {
      const data: CreateHookRequestData = {
        name: form.name.trim(),
        container_name: form.container_name.trim(),
        registry: form.registry.trim(),
        tag: form.tag.trim()
      }
      if (form.config_extra.trim()) {
        data.config_extra = form.config_extra
      }
      await createHookApi(props.projectId, data)
      ElMessage.success("创建成功，已自动触发一次环境检查")
    }
    visible.value = false
    emit("success")
  } catch {
    // 拦截器已弹错（400 校验失败/名称重复/容器名冲突等）
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    :width="isMobile ? '100%' : '560px'"
    :fullscreen="isMobile"
    :close-on-click-modal="false"
    destroy-on-close
    class="hook-dialog"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      :label-width="isMobile ? undefined : '100px'"
      :label-position="isMobile ? 'top' : 'right'"
    >
      <el-form-item label="服务标识" prop="name">
        <el-input v-model="form.name" placeholder="项目内唯一，如 frontend / backend" maxlength="64" />
      </el-form-item>
      <el-form-item label="容器名" prop="container_name">
        <el-input v-model="form.container_name" placeholder="同一目标服务器维度全局唯一" maxlength="128" />
      </el-form-item>
      <el-form-item label="镜像仓库" prop="registry">
        <el-input v-model="form.registry" placeholder="如 registry.cn-hangzhou.aliyuncs.com/ns/app" />
      </el-form-item>
      <el-form-item label="默认 tag" prop="tag">
        <el-input v-model="form.tag" placeholder="默认拉取版本，webhook/手动部署可覆盖" />
      </el-form-item>
      <el-form-item label="扩展配置" prop="config_extra">
        <el-input
          v-model="form.config_extra"
          type="textarea"
          class="yaml-input"
          :rows="isMobile ? 12 : 8"
          :placeholder="`可选，YAML 格式，仅支持 ports/env/health_check/restart：\n${CONFIG_EXTRA_PLACEHOLDER}`"
        />
        <div class="config-tip">
          仅扩展项；权威字段（容器名/镜像仓库/tag）请使用上方表单。类型不符后端将校验失败。
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="dialog-footer">
        <el-button @click="visible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" @click="onSubmit">
          确定
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style lang="scss" scoped>
.config-tip {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;

  .el-button {
    margin-left: 0;
  }
}

// 全屏弹窗（移动端）：头部与底部固定，仅表单主体滚动，底部按钮始终可见
:global(.hook-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.hook-dialog.is-fullscreen .el-dialog__header),
:global(.hook-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.hook-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

// 移动端（<992px）：底部按钮等分全宽（触摸目标 ≥44px），YAML 扩展项等宽多行
@media (max-width: 991px) {
  .dialog-footer {
    .el-button {
      flex: 1;
      min-height: 44px;
    }
  }
  .yaml-input :deep(.el-textarea__inner) {
    min-height: 200px;
    font-family: Consolas, Monaco, "Courier New", monospace;
    font-size: 13px;
    line-height: 1.6;
  }
}
</style>
