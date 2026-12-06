<script lang="ts" setup>
import type { HookItem } from "@@/apis/cd/type"
import { deleteHookApi, deployHookApi, dockerInstallApi, hookCheckApi, resetHookWebhookApi } from "@@/apis/cd"
import { useDevice } from "@@/composables/useDevice"

/**
 * 钩子卡片（项目详情页 #40 的页面私有子组件，不建路由）
 * - 展示：服务标识/容器名/镜像仓库/tag/last_check（registry_ok、docker_installed ✓/✗ 与检查时间）
 * - webhook 规范展示：URL、cURL 调用示例、入参/出参 JSON 字段说明，均支持一键复制
 * - 操作：检查（hookCheckApi）/ 手动部署（可选 tag 覆盖，202 受理）/ 重置 webhook（旧地址失效）/
 *   docker 未安装时的「下载安装」（dockerInstallApi）/ 编辑（emit edit）/ 删除（确认后删除）
 * - 组件内不重复弹业务错误（拦截器已统一 ElMessage.error），catch 只做 loading 收尾；
 *   删除/重置/检查等变更后 emit("changed")，由父页面静默刷新钩子列表取权威数据
 * - 移动端（<992px，useDevice().isMobile）：信息单列、操作按钮等分全宽、复制按钮全宽，
 *   webhook 代码块可长按选中；二次确认弹窗全屏。桌面端保持原有布局与交互
 */

interface Props {
  /** 钩子数据（父页面 listHooksApi 出参条目） */
  hook: HookItem
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /** 打开编辑弹窗（父页面渲染 HookDialog） */
  edit: []
  /** 卡片内发生变更（删除/重置 webhook/检查完成），父页面静默刷新列表 */
  changed: []
}>()

// #region 展示映射

/** 设备判定：移动端信息单列 / 按钮全宽 / 确认弹窗全屏，桌面端保持原布局 */
const { isMobile } = useDevice()

/** 二次确认弹窗的 customClass：移动端全屏（ElMessageBox 挂在 body 上，需全局样式） */
const msgBoxClass = computed(() => (isMobile.value ? "mobile-msgbox" : ""))

/** last_check 展示：是否已检查过 */
const hasCheck = computed(() => props.hook.last_check !== null)

/** 检查时间展示（未检查显示 -） */
const checkedAtText = computed(() => props.hook.last_check?.checked_at || "-")

// #endregion

// #region 一键复制（页面私有实现，项目未引入 vueuse）

/** 复制文本到剪贴板；优先 Clipboard API，非安全上下文回退 execCommand */
async function copyText(text: string) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      const ta = document.createElement("textarea")
      ta.value = text
      ta.style.position = "fixed"
      ta.style.opacity = "0"
      document.body.appendChild(ta)
      ta.select()
      document.execCommand("copy")
      document.body.removeChild(ta)
    }
    ElMessage.success("已复制")
  } catch {
    ElMessage.error("复制失败，请手动复制")
  }
}

/** webhook 调用示例（image 必须以钩子 registry 开头，tag 覆盖钩子默认版本） */
const curlExample = computed(() => {
  return `curl -X POST '${props.hook.webhook_url}' -H 'Content-Type: application/json' -d '{"image": "${props.hook.registry}", "tag": "${props.hook.tag}"}'`
})

// #endregion

// #region 环境检查

const checking = ref(false)

/** 环境检查：同步返回检查结果并更新 last_check，变更后通知父页面刷新 */
async function onCheck() {
  checking.value = true
  try {
    const res = await hookCheckApi(props.hook.id)
    ElMessage.success(`检查完成：${res.registry_message}`)
    emit("changed")
  } catch {
    // 拦截器已弹错（404/500 SSH 不可用等），此处只收 loading
  } finally {
    checking.value = false
  }
}

// #endregion

// #region 手动部署（可选 tag 覆盖）

/** 手动部署：prompt 填写可选覆盖 tag，留空使用钩子默认 tag；202 受理即入队 */
function onDeploy() {
  ElMessageBox.prompt("本次部署版本，留空使用钩子默认 tag", "手动部署", {
    confirmButtonText: "部署",
    cancelButtonText: "取消",
    inputValue: props.hook.tag,
    inputPattern: /\S+|^$/,
    inputErrorMessage: "版本号不能为纯空格",
    customClass: msgBoxClass.value
  }).then(async ({ value }) => {
    const tag = (value ?? "").trim()
    try {
      const res = await deployHookApi(props.hook.id, tag ? { tag } : undefined)
      ElMessage.success(`已入队（执行 ID：${res.execution_id}），进度可在下方「部署日志」面板查看`)
    } catch {
      // 拦截器已弹错
    }
  }).catch(() => {})
}

// #endregion

// #region docker 安装（last_check.docker_installed=false 时展示）

const installing = ref(false)

/** 下载安装 docker：202 受理即入队，安装过程在部署日志面板可见 */
async function onDockerInstall() {
  installing.value = true
  try {
    const res = await dockerInstallApi(props.hook.id)
    ElMessage.success(`安装任务已受理（执行 ID：${res.execution_id}），进度可在下方「部署日志」面板查看`)
  } catch {
    // 拦截器已弹错（409 已安装 docker 等）
  } finally {
    installing.value = false
  }
}

// #endregion

// #region 重置 webhook

/** 重置 webhook：旧地址立即失效，成功后通知父页面刷新取新 URL */
function onResetWebhook() {
  ElMessageBox.confirm("重置后旧 webhook 地址立即失效，CI 中配置的地址需同步更新。确认重置？", "重置 Webhook", {
    type: "warning",
    confirmButtonText: "重置",
    cancelButtonText: "取消",
    customClass: msgBoxClass.value
  }).then(async () => {
    try {
      await resetHookWebhookApi(props.hook.id)
      ElMessage.success("已重置，旧地址已失效，请使用列表中的新地址")
      emit("changed")
    } catch {
      // 拦截器已弹错
    }
  }).catch(() => {})
}

// #endregion

// #region 删除钩子

const deleting = ref(false)

/** 删除钩子：确认后调删除接口，成功后通知父页面刷新 */
function onDelete() {
  ElMessageBox.confirm(`确认删除钩子「${props.hook.name}」？删除后其 webhook 地址与部署配置一并失效。`, "删除钩子", {
    type: "warning",
    confirmButtonText: "删除",
    cancelButtonText: "取消",
    customClass: msgBoxClass.value
  }).then(async () => {
    deleting.value = true
    try {
      await deleteHookApi(props.hook.id)
      ElMessage.success("已删除")
      emit("changed")
    } catch {
      // 拦截器已弹错
    } finally {
      deleting.value = false
    }
  }).catch(() => {})
}

// #endregion
</script>

<template>
  <el-card class="hook-card" shadow="never">
    <template #header>
      <div class="hook-header">
        <div class="hook-title">
          <span class="hook-name">{{ hook.name }}</span>
          <!-- 最近检查结果标签：未检查/仓库连通性/docker 安装状态 -->
          <el-tag v-if="!hasCheck" size="small" type="info">
            尚未检查
          </el-tag>
          <template v-else>
            <el-tag size="small" :type="hook.last_check!.registry_ok ? 'success' : 'danger'" class="ml8">
              仓库{{ hook.last_check!.registry_ok ? "可达" : "不可达" }}
            </el-tag>
            <el-tag size="small" :type="hook.last_check!.docker_installed ? 'success' : 'warning'" class="ml8">
              docker {{ hook.last_check!.docker_installed ? "已安装" : "未安装" }}
            </el-tag>
          </template>
        </div>
        <div class="hook-actions">
          <el-button size="small" :loading="checking" @click="onCheck">
            检查
          </el-button>
          <el-button size="small" type="primary" plain @click="onDeploy">
            手动部署
          </el-button>
          <el-button size="small" @click="emit('edit')">
            编辑
          </el-button>
          <el-button size="small" type="danger" plain :loading="deleting" @click="onDelete">
            删除
          </el-button>
        </div>
      </div>
    </template>

    <!-- 基础配置（移动端单列，桌面端两列） -->
    <el-descriptions :column="isMobile ? 1 : 2" size="small" border>
      <el-descriptions-item label="容器名">
        {{ hook.container_name }}
      </el-descriptions-item>
      <el-descriptions-item label="默认 tag">
        {{ hook.tag }}
      </el-descriptions-item>
      <el-descriptions-item label="镜像仓库" :span="isMobile ? 1 : 2">
        {{ hook.registry }}
      </el-descriptions-item>
      <el-descriptions-item label="检查结果" :span="isMobile ? 1 : 2">
        <template v-if="hasCheck">
          {{ hook.last_check!.registry_message }}（检查时间：{{ checkedAtText }}）
        </template>
        <template v-else>
          尚未执行环境检查，请点击右上角「检查」
        </template>
      </el-descriptions-item>
    </el-descriptions>

    <!-- docker 未安装：提供下载安装入口，安装过程在部署日志面板可见 -->
    <el-alert
      v-if="hasCheck && !hook.last_check!.docker_installed"
      class="install-alert"
      type="warning"
      :closable="false"
      show-icon
    >
      <template #title>
        <span>目标服务器未安装 docker，无法执行部署</span>
        <el-button size="small" type="warning" :loading="installing" class="install-btn" @click="onDockerInstall">
          下载安装
        </el-button>
      </template>
    </el-alert>

    <!-- webhook 规范展示：URL / cURL 示例 / 入参出参说明，均可一键复制 -->
    <el-collapse class="webhook-panel">
      <el-collapse-item name="webhook">
        <template #title>
          <span class="webhook-title">Webhook 调用规范（供 CI 接入）</span>
        </template>
        <div class="webhook-row">
          <span class="webhook-label">Webhook URL</span>
          <el-button size="small" link type="primary" @click="copyText(hook.webhook_url)">
            复制地址
          </el-button>
          <el-button size="small" link type="warning" @click="onResetWebhook">
            重置 webhook
          </el-button>
        </div>
        <pre class="code-block">{{ hook.webhook_url }}</pre>

        <div class="webhook-row">
          <span class="webhook-label">cURL 调用示例</span>
          <el-button size="small" link type="primary" @click="copyText(curlExample)">
            复制命令
          </el-button>
        </div>
        <pre class="code-block">{{ curlExample }}</pre>

        <div class="webhook-row">
          <span class="webhook-label">入参（JSON Body，无需 JWT 鉴权）</span>
          <el-button size="small" link type="primary" @click="copyText('{ &quot;image&quot;: &quot;镜像完整地址（必须以钩子 registry 开头）&quot;, &quot;tag&quot;: &quot;本次部署版本&quot; }')">
            复制说明
          </el-button>
        </div>
        <pre class="code-block">{
  "image": "镜像完整地址，必须以钩子 registry（{{ hook.registry }}）开头",
  "tag": "本次部署版本，覆盖钩子默认 tag（{{ hook.tag }}）"
}</pre>

        <div class="webhook-row">
          <span class="webhook-label">出参（HTTP 202，受理即入队）</span>
          <el-button size="small" link type="primary" @click="copyText('{ &quot;accepted&quot;: true, &quot;execution_id&quot;: 123, &quot;hook&quot;: &quot;服务标识&quot;, &quot;project&quot;: &quot;项目名&quot; }')">
            复制说明
          </el-button>
        </div>
        <pre class="code-block">{
  "accepted": true,
  "execution_id": 123,
  "hook": "{{ hook.name }}",
  "project": "项目名"
}</pre>
      </el-collapse-item>
    </el-collapse>
  </el-card>
</template>

<style lang="scss" scoped>
.hook-card {
  .hook-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .hook-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
  }
  .hook-name {
    font-weight: 600;
  }
  .ml8 {
    margin-left: 8px;
  }
  .hook-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
  }
  .install-alert {
    margin-top: 10px;
    :deep(.el-alert__content) {
      width: 100%;
    }
    .install-btn {
      margin-left: 12px;
    }
  }
  .webhook-panel {
    margin-top: 10px;
    border-top: none;

    :deep(.el-collapse-item__header) {
      border-top: none;
    }
  }
  .webhook-title {
    font-size: 13px;
    color: var(--el-text-color-regular);
  }
  .webhook-row {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
  }
  .webhook-label {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-regular);
  }
  .code-block {
    margin: 6px 0 0;
    padding: 8px 12px;
    overflow: auto;
    font-family: Consolas, Monaco, "Courier New", monospace;
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
    background-color: var(--el-fill-color-light);
    border-radius: 4px;
    white-space: pre-wrap;
    word-break: break-all;
  }
}

// 移动端二次确认弹窗全屏：ElMessageBox 挂载在 body 上，scoped 失效，用全局样式；
// 仅当弹窗带 mobile-msgbox 类（isMobile）时生效，桌面端保持默认居中弹窗
:global(.mobile-msgbox) {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  width: 100% !important;
  max-width: 100% !important;
  height: 100%;
  margin: 0;
  overflow: hidden;
  border-radius: 0;
  box-shadow: none;
  padding-bottom: calc(var(--el-messagebox-padding-primary) + env(safe-area-inset-bottom));
}
:global(.mobile-msgbox .el-message-box__header) {
  flex-shrink: 0;
}
:global(.mobile-msgbox .el-message-box__content) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
:global(.mobile-msgbox .el-message-box__btns) {
  flex-shrink: 0;
  gap: 8px;
  margin-top: auto;
}
:global(.mobile-msgbox .el-message-box__btns .el-button) {
  flex: 1;
  min-height: 44px;
  margin-left: 0;
}

// 移动端（<992px）：头部与操作区纵向排列，四类操作等分两列、安装按钮全宽；
// 复制按钮全宽、代码块允许长按选中（不设 user-select: none），桌面端保持原布局
@media (max-width: 991px) {
  .hook-card {
    :deep(.el-card__body) {
      padding: 12px;
    }
    :deep(.el-card__header) {
      padding: 12px;
    }
    .hook-header {
      flex-direction: column;
      align-items: stretch;
    }
    .hook-actions {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      width: 100%;

      .el-button {
        width: 100%;
        min-height: 44px;
        margin-left: 0;
      }
    }
    .install-alert {
      :deep(.el-alert__title) {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
      }
      .install-btn {
        margin-left: 0;
        min-height: 44px;
      }
    }
    .webhook-row {
      flex-direction: column;
      align-items: stretch;
      gap: 6px;

      .el-button {
        width: 100%;
        min-height: 44px;
        margin-left: 0;
      }
    }
    .code-block {
      -webkit-touch-callout: default;
      -webkit-user-select: text;
      user-select: text;
    }
  }
}
</style>
