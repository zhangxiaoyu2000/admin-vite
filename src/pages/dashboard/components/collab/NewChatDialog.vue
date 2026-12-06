<script lang="ts" setup>
import type { CreateAiChatResponseData } from "@@/apis/ai/type"
import { createAiChatApi, progressSummaryApi } from "@@/apis/ai"
import { getTreeApi } from "@@/apis/cd"
import { useDevice } from "@@/composables/useDevice"

/**
 * 新建需求分析会话弹窗
 * - 入口：会话列表「新建会话」按钮；URL 带 project 时预选该项目
 * - 项目来源：优先项目目录树 GET /v1/cd/tree；失败回退进度摘要 GET /v1/progress/summary 的项目名
 * - 交互：必须选项目（契约要求 project 必填），title 可选，留空由后端按首条消息生成
 * - 失败态：错误提示由接口拦截器统一处理，本组件只维护提交中的 loading
 * - 移动端（<992px）：弹窗全屏，标签置顶、输入与底部按钮全宽；桌面端仍为 480px 居中弹窗
 */

const props = defineProps<{
  /** 弹窗显隐（v-model） */
  modelValue: boolean
  /** 预选项目（URL ?project= 或当前进度卡片项目） */
  defaultProject?: string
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

const form = reactive({
  project: "",
  title: ""
})

/** 项目候选（来自目录树，失败时回退进度摘要） */
const projectNames = ref<string[]>([])

const projectLoading = ref(false)

const creating = ref(false)

/** 拉取项目候选；两个来源都失败时留空，用户仍可手动输入项目名 */
async function loadProjects() {
  if (projectLoading.value) return
  projectLoading.value = true
  try {
    const tree = await getTreeApi()
    projectNames.value = Array.from(new Set((tree.projects || []).map(item => item.name).filter(Boolean)))
  } catch {
    try {
      const summary = await progressSummaryApi()
      projectNames.value = Array.from(new Set(summary.map(item => item.project).filter(Boolean)))
    } catch {
      projectNames.value = []
    }
  } finally {
    projectLoading.value = false
  }
}

watch(visible, (opened) => {
  if (!opened) return
  form.project = props.defaultProject || ""
  form.title = ""
  if (!projectNames.value.length) loadProjects()
})

async function handleSubmit() {
  const project = form.project.trim()
  if (!project) {
    ElMessage.warning("请选择项目")
    return
  }
  creating.value = true
  try {
    const chat = await createAiChatApi({ project, title: form.title.trim() || undefined })
    emit("created", chat)
    visible.value = false
  } catch {
    // 拦截器已提示，保留弹窗让用户重试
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
            v-model="form.project"
            class="full-width"
            filterable
            allow-create
            default-first-option
            :loading="projectLoading"
            placeholder="选择或输入项目名"
          >
            <el-option v-for="name in projectNames" :key="name" :label="name" :value="name" />
          </el-select>
          <div v-if="!projectLoading && !projectNames.length" class="hint">
            未获取到项目列表，可直接输入项目名（需与项目目录中的项目一致）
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
