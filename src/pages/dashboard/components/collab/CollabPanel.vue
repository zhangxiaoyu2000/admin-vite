<script lang="ts" setup>
import type { AiChatItem, CreateAiChatResponseData } from "@@/apis/ai/type"
import { listAiChatsApi } from "@@/apis/ai"
import { useDevice } from "@@/composables/useDevice"
import { useUserStore } from "@/pinia/stores/user"
import ChatSessionList from "./ChatSessionList.vue"
import ChatWindow from "./ChatWindow.vue"
import NewChatDialog from "./NewChatDialog.vue"

/**
 * 首页「进度与对话」页签的聊天区
 * - 入口：dashboard/index.vue 的 collab 页签（左侧进度卡片由宿主渲染）；移动端由 MobileDashboard 复用
 * - 布局：桌面端左会话列表（按 project_id 分组）+ 右聊天窗口；移动端单列，列表与聊天窗口二选一
 * - 数据：GET /v1/ai-chats；按 URL ?projectId= 过滤并预选该项目最新会话（project_name 仅展示）
 * - 交互：进度卡片切换项目 → 父组件改 query → props.projectId 变化 → 自动选中该项目会话
 * - 移动端：默认停留在会话列表，点会话进入聊天窗口（ChatWindow 的返回按钮回到列表），新建会话后直接进入窗口
 * - 成员只读：can_write=false 或 created_by 非当前登录用户时向 ChatWindow 传 readonly（字段缺失按可写兼容）
 * - 失败态：列表失败显示重试；聊天窗口失败态由 ChatWindow 自己维护
 */

const props = defineProps<{
  /** 当前项目筛选 ID（来自 URL ?projectId=，不传=全部项目） */
  projectId?: number
}>()

const emit = defineEmits<{
  /** 切换项目筛选（父组件同步到 URL query） */
  projectChange: [projectId: number | undefined]
}>()

const chats = ref<AiChatItem[]>([])
const listLoading = ref(false)
const listFailed = ref(false)
const selectedId = ref<number | null>(null)
const createVisible = ref(false)

const { isMobile } = useDevice()
const userStore = useUserStore()

/** 移动端单列视图：true=聊天窗口，false=会话列表；桌面端忽略该状态（恒为双栏） */
const mobileChatOpen = ref(false)

let refreshTimer: ReturnType<typeof setTimeout> | null = null

/** 当前项目下的会话（按 project_id 关联），按最近消息时间倒序 */
const visibleChats = computed(() => {
  const list = props.projectId !== undefined
    ? chats.value.filter(chat => chat.project_id === props.projectId)
    : chats.value
  return [...list].sort((a, b) => (b.last_message_at || "").localeCompare(a.last_message_at || ""))
})

/** 当前筛选项目的展示名（名称仅在展示层使用，缺失时回退「项目 #id」） */
const currentProjectName = computed(() => {
  if (props.projectId === undefined) return ""
  return chats.value.find(chat => chat.project_id === props.projectId)?.project_name || ""
})

/** 当前筛选项目的展示文案 */
const projectLabel = computed(() => {
  if (props.projectId === undefined) return ""
  return currentProjectName.value || `项目 #${props.projectId}`
})

const selectedChat = computed(() => visibleChats.value.find(chat => chat.id === selectedId.value) || null)

/**
 * 当前会话是否成员只读（一项目一会话下的成员权限）
 * - can_write=false → 只读
 * - created_by 存在且不是当前登录用户 → 只读
 * - 字段缺失（后端未升级）→ 按可写兼容，行为与改造前一致
 */
const selectedReadonly = computed(() => {
  const chat = selectedChat.value
  if (!chat) return false
  if (chat.can_write === false) return true
  return !!chat.created_by && chat.created_by !== userStore.username
})

/** 会话列表可能来自新消息回显，选中项需在当前过滤范围内兜底到第一条 */
function ensureSelection() {
  if (!visibleChats.value.length) {
    selectedId.value = null
    return
  }
  if (selectedId.value && visibleChats.value.some(chat => chat.id === selectedId.value)) return
  selectedId.value = visibleChats.value[0].id
}

async function loadChats(silent = false) {
  if (!silent) {
    listLoading.value = true
    listFailed.value = false
  }
  try {
    chats.value = await listAiChatsApi()
    listFailed.value = false
    ensureSelection()
  } catch {
    // 拦截器已提示；非静默失败进失败态并清空，静默刷新保留旧数据
    if (!silent) {
      chats.value = []
      listFailed.value = true
    }
  } finally {
    listLoading.value = false
  }
}

/** 聊天窗口的每条消息都会触发 activity，合并成一次短延迟刷新 */
function scheduleListRefresh() {
  if (refreshTimer) return
  refreshTimer = setTimeout(() => {
    refreshTimer = null
    loadChats(true)
  }, 500)
}

function handleSelect(chatId: number) {
  selectedId.value = chatId
  // 移动端点击会话即进入聊天窗口（单列，列表隐藏）；桌面端双栏同时可见
  if (isMobile.value) mobileChatOpen.value = true
}

/** 移动端聊天窗口返回会话列表 */
function handleBack() {
  mobileChatOpen.value = false
}

function handleCreated(chat: CreateAiChatResponseData) {
  const now = new Date().toISOString()
  const item: AiChatItem = {
    id: chat.id,
    project_id: chat.project_id,
    project_name: chat.project_name,
    title: chat.title,
    status: chat.status,
    created_by: chat.created_by,
    can_write: chat.can_write,
    created_at: now,
    last_message_at: now
  }
  chats.value = [item, ...chats.value]
  selectedId.value = chat.id
  // 新会话创建后直接进入该会话（移动端从弹窗回到窗口，桌面端选中右栏）
  mobileChatOpen.value = true
  // 新会话绑定项目后同步 URL，刷新后可恢复到该项目
  emit("projectChange", chat.project_id)
  loadChats(true)
}

function handleChatUpdated(chatId: number, status: AiChatItem["status"]) {
  const target = chats.value.find(chat => chat.id === chatId)
  if (target) target.status = status
  loadChats(true)
}

function clearProject() {
  emit("projectChange", undefined)
}

watch(() => props.projectId, () => {
  // 切换项目时优先展示该项目最新会话
  selectedId.value = null
  ensureSelection()
})

watch(() => visibleChats.value.length, () => {
  ensureSelection()
})

onMounted(() => loadChats())

onBeforeUnmount(() => {
  if (refreshTimer) {
    clearTimeout(refreshTimer)
    refreshTimer = null
  }
})
</script>

<template>
  <div class="collab-panel" :class="{ 'mobile-window-open': isMobile && mobileChatOpen && !!selectedChat }">
    <div class="session-col">
      <ChatSessionList
        :chats="visibleChats"
        :loading="listLoading"
        :failed="listFailed"
        :project-id="props.projectId"
        :project-name="currentProjectName"
        :selected-id="selectedId"
        @select="handleSelect"
        @create="createVisible = true"
        @clear-project="clearProject"
        @retry="loadChats()"
      />
    </div>

    <div class="window-col">
      <ChatWindow
        v-if="selectedChat && (!isMobile || mobileChatOpen)"
        :chat="selectedChat"
        :readonly="selectedReadonly"
        @activity="scheduleListRefresh"
        @chat-updated="handleChatUpdated"
        @back="handleBack"
      />
      <el-card v-else shadow="never" class="empty-window">
        <el-empty :image-size="72" :description="props.projectId !== undefined ? `项目「${projectLabel}」暂无会话，可新建会话发起需求` : '选择一个会话，或新建会话发起需求'">
          <el-button type="primary" @click="createVisible = true">
            新建会话
          </el-button>
        </el-empty>
      </el-card>
    </div>

    <NewChatDialog
      v-model="createVisible"
      :default-project-id="props.projectId"
      @created="handleCreated"
    />
  </div>
</template>

<style lang="scss" scoped>
.collab-panel {
  display: flex;
  gap: 12px;
  height: 100%;
  min-height: 520px;
  .session-col {
    flex-shrink: 0;
    width: 280px;
  }
  .window-col {
    flex: 1;
    min-width: 0;
  }
  .empty-window {
    height: 100%;
  }
}

@media (max-width: 991px) {
  // 移动端单列：默认只显示会话列表，点会话后只显示聊天窗口（列表display:none 保留状态，切回桌面恢复双栏）
  .collab-panel {
    display: block;
    min-height: 0;
    .session-col {
      width: 100%;
      max-height: none;
    }
    .window-col {
      min-height: 0;
    }
    // 聊天窗口为 fixed 覆盖层（见 ChatWindow 移动端样式），这里隐藏列表避免背后内容透出
    &.mobile-window-open .session-col {
      display: none;
    }
    // 列表模式下不渲染空态窗口卡片，避免出现「返回列表」缺失的空白区块
    &:not(.mobile-window-open) .window-col {
      display: none;
    }
  }
}
</style>
