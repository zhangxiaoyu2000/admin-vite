<script lang="ts" setup>
import type { AiAccountItem } from "@@/apis/ai/type"
import type { InputInstance } from "element-plus"
import { getAiAccountApi, resetAiAccountTokenApi } from "@@/apis/ai"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"
import AiTokenResetDialog from "./AiTokenResetDialog.vue"

/**
 * AI 服务账户卡片（系统设置页内，不新增路由）
 * - 入口：/settings，由 index.vue 在 admin 角色下挂载
 * - 职责：展示账户状态；重置长期 token 并仅本次明文展示（可一键复制）
 * - 失败态：加载失败展示重试；接口 403 视为无管理员权限，直接隐藏卡片
 * - 移动端（<992px，useDevice().isMobile）：账户信息单列纵向、操作按钮全宽，
 *   新 token 以等宽小字号换行展示避免横向溢出；二次确认改用全屏弹窗（桌面仍为 ElMessageBox）
 */
const { isMobile } = useDevice()

const forbidden = ref(false)

const loading = ref(false)

const failed = ref(false)

const account = ref<AiAccountItem | null>(null)

const resetting = ref(false)

// 移动端全屏确认弹窗显隐（桌面端走 ElMessageBox，不使用该弹窗）
const resetConfirmVisible = ref(false)

// 新 token 只存在组件内存里，关闭/刷新后自然不再展示
const newToken = ref("")

const tokenInputRef = ref<InputInstance>()

// 移动端新 token 以文本块展示，复制失败时改为选中文本便于手动复制
const tokenTextRef = ref<HTMLElement>()

// 拦截器只负责弹错，这里按 403 兜底隐藏，避免非 admin 看到空卡片
function isForbidden(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status === 403
}

// 状态文案按契约示例值翻译，未命中时直接展示原值，避免猜枚举
const statusText = computed(() => {
  if (!account.value) {
    return ""
  }
  return account.value.status === "active" ? "正常" : account.value.status
})

// silent 刷新（重置 token 后同步签发时间）失败时保留旧数据，不打断当前展示
async function load(silent = false) {
  if (!silent) {
    loading.value = true
  }
  try {
    account.value = await getAiAccountApi()
    failed.value = false
  } catch (error) {
    if (isForbidden(error)) {
      forbidden.value = true
      return
    }
    if (!silent) {
      account.value = null
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}

/** 执行重置：成功返回 true；失败（含 403）返回 false，错误提示由拦截器统一负责 */
async function doReset() {
  resetting.value = true
  try {
    const data = await resetAiAccountTokenApi()
    newToken.value = data.token
    ElMessage.success("Token 已重置，请立即复制保存")
    // 契约未返回新的签发时间，重新拉一次状态让展示与实际一致
    await load(true)
    return true
  } catch (error) {
    if (isForbidden(error)) {
      forbidden.value = true
    }
    return false
  } finally {
    resetting.value = false
  }
}

async function handleReset() {
  // 移动端：ElMessageBox 无法全屏，改用本地全屏确认弹窗（桌面端交互保持不变）
  if (isMobile.value) {
    resetConfirmVisible.value = true
    return
  }
  const confirmed = await ElMessageBox.confirm(
    "重置后旧 token 会立即失效，正在使用的常驻 AI 进程与各 skill 环境都需要手动换成新 token。是否继续？",
    "重置 AI 服务账户 Token",
    {
      type: "warning",
      confirmButtonText: "确认重置",
      cancelButtonText: "取消"
    }
  ).then(() => true).catch(() => false)
  if (!confirmed) {
    return
  }
  await doReset()
}

/** 全屏弹窗确认：成功后关闭弹窗；失败保留弹窗与说明，便于查看错误后重试 */
async function onResetConfirm() {
  const success = await doReset()
  if (success) {
    resetConfirmVisible.value = false
  }
}

async function copyToken() {
  if (!newToken.value) {
    return
  }
  try {
    // 非安全上下文下 clipboard 可能不存在，统一走失败提示
    await navigator.clipboard.writeText(newToken.value)
    ElMessage.success("已复制到剪贴板")
  } catch {
    ElMessage.warning("复制失败，请手动选中 token 复制")
    if (isMobile.value) {
      selectTokenText()
    } else {
      tokenInputRef.value?.select()
    }
  }
}

/** 移动端兜底：选中新 token 文本块内容，便于系统复制菜单 */
function selectTokenText() {
  const el = tokenTextRef.value
  if (!el) {
    return
  }
  const range = document.createRange()
  range.selectNodeContents(el)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

function clearToken() {
  newToken.value = ""
}

onMounted(() => {
  load()
})
</script>

<template>
  <el-card v-if="!forbidden" shadow="never" class="ai-account-card">
    <template #header>
      <div class="card-header">
        <span class="card-title">AI 服务账户</span>
        <el-tag size="small" type="info">
          管理员
        </el-tag>
      </div>
    </template>
    <div v-loading="loading" class="card-body">
      <el-result v-if="failed" icon="warning" title="加载失败" sub-title="AI 服务账户状态获取失败，请稍后重试">
        <template #extra>
          <el-button type="primary" @click="load()">
            重试
          </el-button>
        </template>
      </el-result>
      <template v-else-if="account">
        <el-descriptions
          :column="isMobile ? 1 : 2"
          :direction="isMobile ? 'vertical' : 'horizontal'"
          border
          class="account-desc"
        >
          <el-descriptions-item label="用户名">
            {{ account.username }}
          </el-descriptions-item>
          <el-descriptions-item label="角色">
            <el-tag size="small">
              {{ account.role }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag size="small" :type="account.status === 'active' ? 'success' : 'info'">
              {{ statusText }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="Token 签发时间">
            {{ formatDateTime(account.token_issued_at) }}
          </el-descriptions-item>
        </el-descriptions>

        <el-alert
          v-if="newToken"
          class="token-alert"
          type="warning"
          :closable="false"
          show-icon
          title="新 token 仅本次明文展示，关闭或刷新后不再显示"
        >
          <div class="token-box">
            <template v-if="isMobile">
              <!-- 移动端：等宽小字号换行展示，长 token 不横向溢出；可长按选中 -->
              <div ref="tokenTextRef" class="token-text">
                {{ newToken }}
              </div>
              <div class="token-actions">
                <el-button type="primary" @click="copyToken">
                  复制
                </el-button>
                <el-button @click="clearToken">
                  我已保存
                </el-button>
              </div>
            </template>
            <template v-else>
              <el-input ref="tokenInputRef" :model-value="newToken" readonly class="token-input" />
              <el-button type="primary" @click="copyToken">
                复制
              </el-button>
              <el-button @click="clearToken">
                我已保存
              </el-button>
            </template>
          </div>
          <div class="token-tip">
            旧 token 已失效，请手动同步到常驻 AI 进程与各 skill 环境。
          </div>
        </el-alert>

        <div class="actions">
          <el-button class="reset-button" type="danger" plain :loading="resetting" @click="handleReset">
            重置 Token
          </el-button>
          <span class="actions-tip">重置后旧 token 立即失效，需手动同步新 token。</span>
        </div>
      </template>
    </div>
    <!-- 移动端全屏二次确认：桌面端不使用，交互仍为 ElMessageBox -->
    <AiTokenResetDialog
      v-model="resetConfirmVisible"
      :loading="resetting"
      @confirm="onResetConfirm"
    />
  </el-card>
</template>

<style lang="scss" scoped>
.ai-account-card {
  margin-bottom: 16px;
}
.card-header {
  display: flex;
  align-items: center;
  gap: 8px;
}
.card-title {
  font-size: 15px;
  font-weight: 600;
}
.card-body {
  min-height: 120px;
}
.token-alert {
  margin-top: 16px;
}
.token-box {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.token-input {
  flex: 1;
}
// 移动端新 token 文本块：等宽小字号、强制换行，避免长 JWT 撑破卡片
.token-text {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
  word-break: break-all;
  white-space: pre-wrap;
  user-select: text;
}
.token-actions {
  display: flex;
  gap: 8px;
}
.token-actions .el-button {
  flex: 1;
  margin-left: 0;
  min-height: 44px;
}
.token-tip {
  margin-top: 8px;
  font-size: 12px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}
.actions-tip {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

// 移动端（<992px）：账户信息单列、token 与操作纵向堆叠、按钮全宽，触摸目标 ≥44px
@media (max-width: 991px) {
  .token-box {
    flex-direction: column;
    align-items: stretch;
  }
  .token-text {
    max-height: 160px;
    overflow-y: auto;
  }
  .actions {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .reset-button {
    width: 100%;
    min-height: 44px;
  }
  .actions-tip {
    line-height: 1.5;
  }
  // 长用户名/角色值可换行，避免纵向描述列表被内容撑宽
  :deep(.account-desc .el-descriptions__content) {
    word-break: break-all;
  }
}
</style>
