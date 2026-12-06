<script lang="ts" setup>
import type { AiChatItem, CreateAiChatResponseData } from "@@/apis/ai/type"
import { listAiChatsApi } from "@@/apis/ai"
import ChatSessionList from "./ChatSessionList.vue"
import ChatWindow from "./ChatWindow.vue"
import NewChatDialog from "./NewChatDialog.vue"

/**
 * 首页「进度与对话」页签的聊天区
 * - 入口：dashboard/index.vue 的 collab 页签（左侧进度卡片由宿主渲染）
 * - 布局：左会话列表（按项目分组）+ 右聊天窗口
 * - 数据：GET /v1/ai-chats；按 URL ?project= 过滤并预选该项目最新会话
 * - 交互：进度卡片切换项目 → 父组件改 query → props.project 变化 → 自动选中该项目会话
 * - 失败态：列表失败显示重试；聊天窗口失败态由 ChatWindow 自己维护
 */

const props = defineProps<{
  /** 当前项目筛选（来自 URL ?project=，不传=全部项目） */
  project?: string
}>()

const emit = defineEmits<{
  /** 切换项目筛选（父组件同步到 URL query） */
  projectChange: [project: string | undefined]
}>()

const chats = ref<AiChatItem[]>([])
const listLoading = ref(false)
const listFailed = ref(false)
const selectedId = ref<number | null>(null)
const createVisible = ref(false)

let refreshTimer: ReturnType<typeof setTimeout> | null = null

/** 当前项目下的会话，按最近消息时间倒序 */
const visibleChats = computed(() => {
  const list = props.project ? chats.value.filter(chat => chat.project === props.project) : chats.value
  return [...list].sort((a, b) => (b.last_message_at || "").localeCompare(a.last_message_at || ""))
})

const selectedChat = computed(() => visibleChats.value.find(chat => chat.id === selectedId.value) || null)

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
}

function handleCreated(chat: CreateAiChatResponseData) {
  const now = new Date().toISOString()
  const item: AiChatItem = {
    id: chat.id,
    project: chat.project,
    title: chat.title,
    status: chat.status,
    created_at: now,
    last_message_at: now
  }
  chats.value = [item, ...chats.value]
  selectedId.value = chat.id
  // 新会话绑定项目后同步 URL，刷新后可恢复到该项目
  emit("projectChange", chat.project)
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

watch(() => props.project, () => {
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
  <div class="collab-panel">
    <div class="session-col">
      <ChatSessionList
        :chats="visibleChats"
        :loading="listLoading"
        :failed="listFailed"
        :project="props.project"
        :selected-id="selectedId"
        @select="handleSelect"
        @create="createVisible = true"
        @clear-project="clearProject"
        @retry="loadChats()"
      />
    </div>

    <div class="window-col">
      <ChatWindow
        v-if="selectedChat"
        :chat="selectedChat"
        @activity="scheduleListRefresh"
        @chat-updated="handleChatUpdated"
      />
      <el-card v-else shadow="never" class="empty-window">
        <el-empty :image-size="72" :description="props.project ? `项目「${props.project}」暂无会话，可新建会话发起需求` : '选择一个会话，或新建会话发起需求'">
          <el-button type="primary" @click="createVisible = true">
            新建会话
          </el-button>
        </el-empty>
      </el-card>
    </div>

    <NewChatDialog
      v-model="createVisible"
      :default-project="props.project"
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

@media (max-width: 992px) {
  .collab-panel {
    flex-direction: column;
    .session-col {
      width: 100%;
      max-height: 260px;
    }
    .window-col {
      min-height: 520px;
    }
  }
}
</style>
