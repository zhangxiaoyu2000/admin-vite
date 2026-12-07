<script lang="ts" setup>
import type { AiProjectItem, CreateAiChatResponseData } from "@@/apis/ai/type"
import { createAiChatApi, listAiChatsApi, listAiProjectsApi } from "@@/apis/ai"
import { useDevice } from "@@/composables/useDevice"

/**
 * 新建需求分析会话弹窗
 * - 入口：会话列表「新建会话」按钮；URL 带 projectId 时预选该项目
 * - 项目来源：GET /v1/ai/projects；展示「项目名 + 文件夹路径」区分同名项目
 * - 关联键：提交 project_id（名称只用于展示，不再按名称关联）
 * - 交互：必须选项目（契约要求 project_id 必填），title 可选，留空由后端按首条消息生成
 * - 一项目一会话：创建返回 409 时不弹普通失败，改为查列表找到该项目 open 会话并直接进入
 * - 失败态：其他错误提示由接口拦截器统一处理，本组件只维护提交中的 loading
 * - 移动端（<992px）：弹窗全屏，标签置顶、输入与底部按钮全宽；桌面端仍为 480px 居中弹窗
 */

const props = defineProps<{
  /** 弹窗显隐（v-model） */
  modelValue: boolean
  /** 预选项目 ID（URL ?projectId= 或当前进度卡片项目） */
  defaultProjectId?: number
}>()

const emit = defineEmits<{
  /** 更新显隐 */
  "update:modelValue": [visible: boolean]
  /** 创建成功，回传新会话 */
  "created": [chat: CreateAiChatResponseData]
}>()

const { isMobile } = useDevice()

const visible = computed({
  get: () => props.modelValue,
  set: value => emit("update:modelValue", value)
})

const form = reactive<{ projectId?: number, title: string }>({
  projectId: undefined,
  title: ""
})

/** 项目候选（GET /v1/ai/projects） */
const projects = ref<AiProjectItem[]>([])

const projectLoading = ref(false)

const creating = ref(false)

/** 同名项目靠文件夹路径区分；路径缺失时只显示名称 */
function projectLabel(item: AiProjectItem) {
  return item.folder_path ? `${item.name}（${item.folder_path}）` : item.name
}

/** 预选项目不在候选列表时补一条占位项，避免选择框只显示一个数字 */
const options = computed<AiProjectItem[]>(() => {
  const id = form.projectId
  if (id === undefined || projects.value.some(item => item.id === id)) return projects.value
  return [
    { id, name: `项目 #${id}`, folder_path: "", repo: {}, is_private: false, project_type: "" },
    ...projects.value
  ]
})

/** 拉取项目候选；失败时留空并提示重试（不支持手动输入名称，避免按名称关联） */
async function loadProjects() {
  if (projectLoading.value) return
  projectLoading.value = true
  try {
    projects.value = await listAiProjectsApi()
  } catch {
    projects.value = []
  } finally {
    projectLoading.value = false
  }
}

watch(visible, (opened) => {
  if (!opened) return
  form.projectId = props.defaultProjectId
  form.title = ""
  if (!projects.value.length) loadProjects()
})

/** 是否为 HTTP 409（一项目一会话：该项目已有进行中的会话） */
function isConflictError(error: unknown) {
  return (error as { response?: { status?: number } }).response?.status === 409
}

/** 409 后查列表找该项目进行中的会话（找不到或查询失败返回 null，保留原错误处理） */
async function findOpenChat(projectId: number) {
  try {
    const chats = await listAiChatsApi()
    return chats.find(chat => chat.project_id === projectId && chat.status === "open") || null
  } catch {
    return null
  }
}

async function handleSubmit() {
  const projectId = form.projectId
  if (projectId === undefined) {
    ElMessage.warning("请选择项目")
    return
  }
  creating.value = true
  try {
    // 409 由页面自行处理（自动打开已有会话），避免拦截器重复提示
    const chat = await createAiChatApi({ project_id: projectId, title: form.title.trim() || undefined }, { skipErrorMessage: true })
    emit("created", chat)
    visible.value = false
  } catch (error) {
    // 409=该项目已有进行中的会话，自动进入已有会话而不是当作失败
    if (!isConflictError(error)) {
      ElMessage.error((error as Error).message || "创建会话失败")
      return
    }
    const existing = await findOpenChat(projectId)
    if (!existing || existing.status !== "open") {
      ElMessage.warning((error as Error).message || "该项目已有进行中的会话，请到会话列表查看")
      return
    }
    const chat: CreateAiChatResponseData = {
      id: existing.id,
      project_id: existing.project_id,
      project_name: existing.project_name,
      title: existing.title,
      status: existing.status,
      created_by: existing.created_by,
      can_write: existing.can_write
    }
    ElMessage.info("该项目已有进行中的会话，已为你打开")
    emit("created", chat)
    visible.value = false
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    title="新建需求会话"
    :width="isMobile ? '100%' : '480px'"
    :fullscreen="isMobile"
    append-to-body
    :close-on-click-modal="!creating"
  >
    <div class="dialog-body">
      <el-form
        :label-width="isMobile ? 'auto' : '72px'"
        :label-position="isMobile ? 'top' : 'right'"
        @submit.prevent
      >
        <el-form-item label="项目" required>
          <el-select
            v-model="form.projectId"
            class="full-width"
            filterable
            default-first-option
            :loading="projectLoading"
            placeholder="选择项目"
          >
            <el-option v-for="item in options" :key="item.id" :label="projectLabel(item)" :value="item.id" />
          </el-select>
          <div v-if="!projectLoading && !projects.length" class="hint">
            未获取到项目列表，请稍后重试（会话按项目 ID 关联，不支持手动输入项目名）
          </div>
        </el-form-item>
        <el-form-item label="标题">
          <el-input v-model="form.title" maxlength="60" show-word-limit placeholder="可选，留空按首条消息自动生成" />
        </el-form-item>
      </el-form>
    </div>
    <template #footer>
      <div class="dialog-footer">
        <el-button class="footer-btn" :disabled="creating" @click="visible = false">
          取消
        </el-button>
        <el-button class="footer-btn" type="primary" :loading="creating" @click="handleSubmit">
          创建
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style lang="scss" scoped>
.full-width {
  width: 100%;
}
.hint {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}
.dialog-footer {
  display: flex;
  justify-content: flex-end;
}

/* 移动端：全屏弹窗内输入与底部按钮全宽，主操作在上（桌面端样式不变） */
@media (max-width: 991px) {
  .dialog-footer {
    flex-direction: column-reverse;
    gap: 8px;
    .footer-btn {
      width: 100%;
      min-height: 44px;
      margin-left: 0;
    }
  }
  .dialog-body {
    // iOS 输入框字号小于 16px 会自动放大页面
    :deep(.el-input__inner),
    :deep(.el-textarea__inner) {
      font-size: 16px;
    }
  }
}
</style>
