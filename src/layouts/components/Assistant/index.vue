<script lang="ts" setup>
import type { AskResponseData, AssistantMessageItem } from "@@/apis/assistant/type"
import { askApi, clearMessagesApi, listMessagesApi } from "@@/apis/assistant"
import { healthTagType, severityTagType } from "@@/utils/format"
import { Close } from "@element-plus/icons-vue"
import { useUserStore } from "@/pinia/stores/user"

/** 问题最大长度（与后端校验一致） */
const MAX_QUESTION = 500

const userStore = useUserStore()

// 仅 analyze 权限用户可见（读 useUserStore 的 permissions）
const visible = computed(() => userStore.permissions.includes("analyze"))

// 对话窗开关（组件常驻 layouts，窗口保持打开时切换路由不清空暂存）
const showDialog = ref(false)

// 输入的问题
const question = ref("")

// 提问中
const asking = ref(false)

// 恢复暂存中
const restoring = ref(false)

/** 会话条目：历史条目仅含摘要，本轮问答附带完整分析结果 */
interface SessionItem {
  /** 提问原文 */
  question: string
  /** 分析摘要 */
  summary: string
  /** 健康等级 */
  health_level: string
  /** 时间（历史条目为 created_at，本轮为响应 timestamp） */
  time: string
  /** 完整分析结果（仅本轮问答有值；历史条目契约不含 issues / recommendations / 耗时，不二次补拉） */
  detail?: AskResponseData
}

// 会话列表（时间正序）
const session = ref<SessionItem[]>([])

// 会话滚动容器
const bodyRef = ref<HTMLElement | null>(null)

// 滚动到底部（恢复与提问后保持最新内容可见）
async function scrollToBottom() {
  await nextTick()
  if (bodyRef.value) {
    bodyRef.value.scrollTop = bodyRef.value.scrollHeight
  }
}

/** 历史暂存条目 → 会话条目 */
function toSessionItem(msg: AssistantMessageItem): SessionItem {
  return { question: msg.question, summary: msg.summary, health_level: msg.health_level, time: msg.created_at }
}

/** 是否降级（source 为 fallback / error 时按成功渲染，并在来源区明示降级原因） */
function isDegraded(detail?: AskResponseData) {
  return detail?.analysis.source === "fallback" || detail?.analysis.source === "error"
}

/** 打开对话窗并恢复本人暂存会话（恢复失败不阻塞提问，拦截器已弹错） */
async function openDialog() {
  showDialog.value = true
  restoring.value = true
  try {
    const messages = await listMessagesApi()
    // 关闭后到达的迟到响应不再回填会话
    if (showDialog.value) {
      session.value = messages.map(toSessionItem)
    }
  } catch {
    // 恢复失败（401/403/429 已由拦截器弹错）：以空会话打开，不阻塞提问
    if (showDialog.value) {
      session.value = []
    }
  } finally {
    restoring.value = false
    scrollToBottom()
  }
}

/** 关闭对话窗：清空本地会话，并调后端清空本人暂存 */
function closeDialog() {
  showDialog.value = false
  session.value = []
  clearMessagesApi().catch(() => {
    // 清空失败（401/403/429 已由拦截器弹错）：本地已清空，后端暂存以下次打开 GET 的实际返回为准
  })
}

/** 点击悬浮人物切换对话窗 */
function toggleDialog() {
  if (showDialog.value) {
    closeDialog()
  } else {
    openDialog()
  }
}

/** 提交问题：空与超长在输入层拦截，不发请求 */
async function ask() {
  const value = question.value.trim()
  if (!value) {
    ElMessage.warning("请输入问题")
    return
  }
  if (value.length > MAX_QUESTION) {
    ElMessage.warning(`问题不能超过 ${MAX_QUESTION} 字`)
    return
  }
  if (asking.value) return
  asking.value = true
  try {
    const res = await askApi(value)
    // 成功才追加本轮问答；失败时不渲染任何分析结果
    if (showDialog.value) {
      session.value.push({
        question: res.question,
        summary: res.analysis.summary,
        health_level: res.analysis.health_level,
        time: res.timestamp,
        detail: res
      })
    }
    question.value = ""
    scrollToBottom()
  } catch {
    // 400/401/403/429 已由拦截器按 detail 自动弹错，本轮不追加问答，输入内容保留可重试
  } finally {
    asking.value = false
  }
}
</script>

<template>
  <div v-if="visible">
    <!-- 对话窗：固定右下角，无全屏遮罩，窗口保持打开时可正常浏览页面与切换路由 -->
    <div v-if="showDialog" class="assistant-window">
      <div class="assistant-header">
        <div>
          <div class="assistant-title">
            AI 助手
          </div>
          <div class="assistant-subtitle">
            针对服务器状态的分析与问答
          </div>
        </div>
        <el-icon class="assistant-close" :size="16" @click="closeDialog">
          <Close />
        </el-icon>
      </div>

      <div ref="bodyRef" class="assistant-body">
        <div v-if="restoring" class="assistant-hint">
          恢复暂存会话中…
        </div>
        <el-empty v-else-if="!session.length" :image-size="60" description="暂无会话，输入问题开始分析" />
        <template v-else>
          <div v-for="(item, index) in session" :key="index" class="assistant-item">
            <!-- 提问靠右 -->
            <div class="assistant-question">
              {{ item.question }}
            </div>
            <!-- 回答靠左 -->
            <div class="assistant-answer">
              <div class="assistant-meta">
                <el-tag :type="healthTagType(item.health_level)" size="small">
                  {{ item.health_level }}
                </el-tag>
                <span class="assistant-time">{{ item.time }}</span>
                <template v-if="item.detail">
                  <el-tag size="small" type="info">
                    来源 {{ item.detail.analysis.source }}
                  </el-tag>
                  <el-tag size="small" type="info">
                    耗时 {{ item.detail.elapsed_ms }} ms
                  </el-tag>
                </template>
              </div>
              <div class="assistant-summary">
                {{ item.summary }}
              </div>
              <!-- 降级时明示来源与降级原因 -->
              <div v-if="isDegraded(item.detail)" class="assistant-fallback">
                降级原因：{{ item.detail?.analysis.error || "模型全部降级" }}
              </div>
              <div v-if="item.detail?.analysis.issues?.length" class="assistant-section">
                <div class="assistant-section-title">
                  发现问题
                </div>
                <ul class="assistant-list">
                  <li v-for="(issue, i) in item.detail.analysis.issues" :key="i">
                    <el-tag size="small" :type="severityTagType(issue.severity)" class="mr4">
                      {{ issue.severity }}
                    </el-tag>{{ issue.message }}
                  </li>
                </ul>
              </div>
              <div v-if="item.detail?.analysis.recommendations?.length" class="assistant-section">
                <div class="assistant-section-title">
                  建议
                </div>
                <ul class="assistant-list">
                  <li v-for="(rec, i) in item.detail.analysis.recommendations" :key="i">
                    {{ rec }}
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </template>
      </div>

      <div class="assistant-footer">
        <el-input
          v-model="question"
          type="textarea"
          :rows="2"
          :maxlength="MAX_QUESTION"
          show-word-limit
          resize="none"
          placeholder="请输入关于服务器状态的问题（≤500 字），例如：当前有什么风险？"
        />
        <el-button type="primary" class="assistant-send" :loading="asking" :disabled="!question.trim()" @click="ask">
          {{ asking ? "分析中…" : "提问" }}
        </el-button>
      </div>
    </div>

    <!-- 悬浮卡通人物（内置 SVG/CSS，不依赖外部素材；随主题配色） -->
    <div
      class="assistant-fab"
      :title="showDialog ? '收起 AI 助手' : '打开 AI 助手'"
      @click="toggleDialog"
    >
      <svg viewBox="0 0 64 64" class="assistant-avatar" aria-hidden="true">
        <!-- 天线 -->
        <circle cx="32" cy="8" r="3" fill="var(--el-color-danger)" />
        <line x1="32" y1="11" x2="32" y2="17" stroke="var(--el-color-primary-light-3)" stroke-width="3" stroke-linecap="round" />
        <!-- 头部 -->
        <rect x="9" y="17" width="46" height="38" rx="12" fill="var(--el-color-primary)" />
        <!-- 两侧耳朵 -->
        <rect x="3" y="28" width="6" height="14" rx="3" fill="var(--el-color-primary-light-3)" />
        <rect x="55" y="28" width="6" height="14" rx="3" fill="var(--el-color-primary-light-3)" />
        <!-- 眼睛 -->
        <circle cx="24" cy="32" r="4.5" fill="#ffffff" />
        <circle cx="40" cy="32" r="4.5" fill="#ffffff" />
        <circle cx="24.8" cy="32.8" r="2" fill="#303133" />
        <circle cx="40.8" cy="32.8" r="2" fill="#303133" />
        <!-- 微笑 -->
        <path d="M25 41 Q32 46 39 41" stroke="#ffffff" stroke-width="2.5" fill="none" stroke-linecap="round" />
      </svg>
    </div>
  </div>
</template>

<style lang="scss" scoped>
// 悬浮卡通人物
.assistant-fab {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2000;
  width: 64px;
  height: 64px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 50%;
  background-color: var(--el-bg-color);
  box-shadow: var(--el-box-shadow-light);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 0.2s;
  &:hover {
    transform: translateY(-4px);
  }
}

// 卡通形象（内置 SVG，配色随主题 CSS 变量）
.assistant-avatar {
  width: 44px;
  height: 44px;
  animation: assistant-bob 2.4s ease-in-out infinite;
}

@keyframes assistant-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-3px);
  }
}

// 对话窗：无全屏遮罩，窗口保持打开时可正常操作页面
.assistant-window {
  position: fixed;
  right: 24px;
  bottom: 104px;
  z-index: 2000;
  width: 380px;
  max-width: calc(100vw - 48px);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background-color: var(--el-bg-color);
  box-shadow: var(--el-box-shadow-light);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: assistant-pop 0.2s ease-out;
}

@keyframes assistant-pop {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.assistant-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background-color: var(--el-fill-color-light);
  .assistant-title {
    font-size: 14px;
    font-weight: 600;
  }
  .assistant-subtitle {
    margin-top: 2px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .assistant-close {
    cursor: pointer;
    color: var(--el-text-color-secondary);
    &:hover {
      color: var(--el-color-primary);
    }
  }
}

.assistant-body {
  max-height: 320px;
  overflow-y: auto;
  padding: 12px;
}

.assistant-hint {
  padding: 8px 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  text-align: center;
}

// 问答条目：提问靠右、回答靠左
.assistant-item {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  margin-bottom: 12px;
  .assistant-question {
    max-width: 92%;
    padding: 6px 10px;
    border-radius: 8px;
    background-color: var(--el-color-primary-light-8);
    font-size: 13px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .assistant-answer {
    align-self: flex-start;
    width: 100%;
    margin-top: 6px;
    padding: 8px 10px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    background-color: var(--el-fill-color-lighter);
    font-size: 13px;
    line-height: 1.6;
  }
}

.assistant-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-bottom: 6px;
  .assistant-time {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}

.assistant-summary {
  white-space: pre-wrap;
  word-break: break-word;
}

.assistant-fallback {
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-color-warning);
}

.assistant-section {
  margin-top: 8px;
  .assistant-section-title {
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  ul {
    margin: 0;
    padding-left: 16px;
    li {
      margin-bottom: 4px;
    }
  }
  .mr4 {
    margin-right: 4px;
  }
}

.assistant-footer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  .assistant-send {
    align-self: flex-end;
  }
}

// 窄屏适配（移动端需避让底部 TabBar 与底部安全区）
@media (max-width: 991px) {
  .assistant-fab {
    right: 12px;
    bottom: calc(var(--v3-tabbar-height, 50px) + env(safe-area-inset-bottom) + 16px);
  }
  .assistant-window {
    right: 12px;
    bottom: calc(var(--v3-tabbar-height, 50px) + env(safe-area-inset-bottom) + 92px);
    width: calc(100vw - 24px);
  }
}
</style>
