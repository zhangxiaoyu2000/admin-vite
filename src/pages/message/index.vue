<script lang="ts" setup>
import type { NotificationItem } from "@@/apis/notifications/type"
import type { MobileCardItem } from "@@/components/MobileCardList/type"
import { clearNotificationsApi, deleteNotificationApi, markAllNotificationsReadApi, notificationsApi, unreadCountApi } from "@@/apis/notifications"
import MobileCardList from "@@/components/MobileCardList/index.vue"
import { useDevice } from "@@/composables/useDevice"
import { useSseStore } from "@/pinia/stores/sse"

/**
 * 消息中心（隐藏页面）
 * - 入口：右上角消息按钮面板中的具体消息 / 查看通知历史
 * - 内容：告警 / 系统 / 进度 / 部署的后端通知历史（时间倒序由后端保证），分页 + 类型筛选
 * - 行点击进入 /message/{id} 详情页；操作条支持全部已读 / 删除单条 / 清空
 * - SSE 实时到达仍由全局 store 做本地未读自增；进入本页以后端未读数校准
 * - 移动端（isMobile）：筛选收进顶部下拉，列表改为单列卡片（类型徽标 / 摘要 / 时间 + 查看 / 删除），
 *   分页复用 MobileCardList 的「上一页 / 当前页 / 下一页 + 总数」；桌面端保持原有卡片行 + 分页器
 *
 * 模板必须只有一个根节点：AppMain 用 out-in 过渡包裹路由组件，组件根为多根 fragment 时离场过渡无法结束，
 * 离开本页后 RouterView 会一直渲染为空（页面空白、URL 正常变化、无控制台报错）。注意 SFC 模板里「根元素
 * 之外的 HTML 注释」同样会生成根级注释节点，等价于多根，所以说明性注释只能放在 script 块或根元素内部。
 * 桌面 / 移动分支以根元素内部的 template v-if / template v-else 呈现，DOM 结构与样式不变。
 */
const router = useRouter()

const { isMobile } = useDevice()

const sseStore = useSseStore()

type FilterType = "all" | "alert" | "system" | "pipeline" | "cd"

const filter = ref<FilterType>("all")
const list = ref<NotificationItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const loading = ref(false)
/** 加载失败（移动端由 MobileCardList 展示失败态与重试入口；桌面端仍走空态） */
const failed = ref(false)

/** 头部告警 / 系统消息总数（null 表示获取失败，隐藏标签） */
const alertTotal = ref<number | null>(null)
const systemTotal = ref<number | null>(null)

/** 移动端筛选下拉选项（与桌面端 radio 分组一致） */
const filterOptions: Array<{ value: FilterType, label: string }> = [
  { value: "all", label: "全部" },
  { value: "alert", label: "告警" },
  { value: "system", label: "系统消息" },
  { value: "pipeline", label: "进度" },
  { value: "cd", label: "部署" }
]

/** 移动端卡片操作：查看详情 / 删除单条 */
const mobileActions = [
  { key: "view", label: "查看" },
  { key: "delete", label: "删除", danger: true }
]

/** MobileCardList 的行数据类型为宽松 Record，这里仅做类型桥接，字段原样透传 */
const mobileItems = computed(() => list.value as unknown as MobileCardItem[])

// 刷新列表；失败时置空列表防残留旧数据（错误已由拦截器统一弹中文提示）
async function load() {
  loading.value = true
  failed.value = false
  try {
    const data = await notificationsApi({
      limit: pageSize.value,
      offset: (page.value - 1) * pageSize.value,
      ...(filter.value === "all" ? {} : { type: filter.value })
    })
    list.value = data.list
    total.value = data.total
  } catch {
    list.value = []
    total.value = 0
    failed.value = true
  } finally {
    loading.value = false
  }
}

// 头部类型总数（复用列表接口，各取 1 条只为拿 total）
async function loadCounts() {
  try {
    const [alerts, systems] = await Promise.all([
      notificationsApi({ type: "alert", limit: 1 }),
      notificationsApi({ type: "system", limit: 1 })
    ])
    alertTotal.value = alerts.total
    systemTotal.value = systems.total
  } catch {
    // 失败时隐藏头部计数标签，不影响列表
    alertTotal.value = null
    systemTotal.value = null
  }
}

// 进入页面：以后端未读数校准全局未读数（SSE 到达仍由 store 本地自增）
async function calibrateUnread() {
  try {
    const { count } = await unreadCountApi()
    sseStore.unread = count
  } catch {
    // 校准失败不影响页面，保持本地未读数
  }
}

function handleFilterChange() {
  page.value = 1
  load()
}

function handlePageChange() {
  load()
}

function handleSizeChange() {
  page.value = 1
  load()
}

/** 移动端简化分页：MobileCardList 回传目标页码 */
function handleMobilePageChange(target: number) {
  page.value = target
  load()
}

/** 移动端卡片摘要：item 为 MobileCardList 的宽松行类型，转回 NotificationItem 读取 content */
function mobileBrief(item: MobileCardItem) {
  return briefText(item as unknown as NotificationItem)
}

/** 移动端卡片操作分发（查看 / 删除） */
function handleMobileAction(key: string, item: MobileCardItem) {
  const message = item as unknown as NotificationItem
  if (key === "view") {
    goDetail(message)
    return
  }
  if (key === "delete") {
    handleDelete(message)
  }
}

function typeTagType(type: string) {
  if (type === "alert") return "danger"
  if (type === "pipeline") return "primary"
  if (type === "cd") return "success"
  return "warning"
}

function typeLabel(type: string) {
  if (type === "alert") return "告警"
  if (type === "system") return "系统消息"
  if (type === "pipeline") return "进度"
  if (type === "cd") return "部署"
  // 前端枚举落后于后端时不让标签空着，直接回显原类型值
  return type || "未知类型"
}

/** pipeline/cd 通知摘要：按契约 content 的 project/skill/stage/status/message 拼接 */
function collabBrief(content: Record<string, unknown>): string {
  const c = (content || {}) as {
    project?: string
    skill?: string
    stage?: string
    status?: string
    message?: string
    text?: string
  }
  const parts = [c.project, c.skill, c.stage, c.status].filter((v): v is string => Boolean(v))
  if (c.message) parts.push(c.message)
  if (parts.length) return parts.join(" · ")
  // 结构不符（旧数据 / 未知来源）时退回 text/message，再退化为原文 JSON
  return c.text || c.message || rawText(content)
}

/** content 原文兜底：序列化异常时返回占位文案，保证列表渲染不抛错 */
function rawText(content: unknown): string {
  try {
    return JSON.stringify(content) || "消息"
  } catch {
    return "消息"
  }
}

/** 列表一句话摘要（完整字段见 /message/{id} 详情页） */
function briefText(item: NotificationItem): string {
  const c = (item.content || {}) as {
    text?: string
    message?: string
    trigger_reason?: string
    analysis?: { summary?: string }
    subscribers?: number
  }
  if (item.type === "alert") return c.analysis?.summary || c.trigger_reason || "服务器指标异常"
  if (item.type === "pipeline" || item.type === "cd") return collabBrief(item.content)
  if (item.type === "system") return c.text || c.message || (c.subscribers != null ? `当前订阅者 ${c.subscribers} 个` : "系统消息")
  // 未知类型兜底：沿用 text/message 摘要，再退化为原文 JSON
  return c.text || c.message || rawText(item.content)
}

/** ISO 时间 → "YYYY-MM-DD HH:mm:ss" */
function timeText(iso: string) {
  return (iso || "").replace("T", " ").slice(0, 19)
}

function goDetail(item: NotificationItem) {
  router.push(`/message/${item.id}`)
}

async function handleReadAll() {
  try {
    const { updated } = await markAllNotificationsReadApi()
    ElMessage.success(`已将 ${updated} 条消息标记为已读`)
    list.value.forEach((item) => {
      item.is_read = true
    })
    sseStore.unread = 0
  } catch {
    // 失败已由拦截器弹错
  }
}

async function handleDelete(item: NotificationItem) {
  try {
    await deleteNotificationApi(item.id)
    ElMessage.success("已删除")
    // 当前页仅剩这条且不是第一页时回退一页
    if (list.value.length === 1 && page.value > 1) page.value--
    await Promise.all([load(), loadCounts(), calibrateUnread()])
  } catch {
    // 失败已由拦截器弹错
  }
}

function handleClear() {
  ElMessageBox.confirm("确定清空全部消息记录？该操作不可恢复。", "提示", { type: "warning" })
    .then(async () => {
      await clearNotificationsApi()
      ElMessage.success("已清空")
      page.value = 1
      await Promise.all([load(), loadCounts(), calibrateUnread()])
    })
    .catch(() => {
      // 取消确认框 / 清空失败（失败已由拦截器弹错）
    })
}

onMounted(() => {
  load()
  loadCounts()
  calibrateUnread()
})

watch(filter, handleFilterChange)
</script>

<template>
  <div class="app-container" :class="{ 'message-mobile': isMobile }">
    <!-- 桌面端：保持原有布局（类型 radio 筛选 + 卡片行 + 完整分页器） -->
    <template v-if="!isMobile">
      <el-card v-loading="loading" shadow="never">
        <template #header>
          <div class="card-header">
            <span>
              消息中心
              <el-tag v-if="alertTotal != null" size="small" type="danger" class="ml8" :disable-transitions="true">{{ alertTotal }} 告警</el-tag>
              <el-tag v-if="systemTotal != null" size="small" type="warning" :disable-transitions="true">{{ systemTotal }} 系统消息</el-tag>
            </span>
            <div class="ops">
              <el-radio-group v-model="filter" size="small">
                <el-radio-button value="all">
                  全部
                </el-radio-button>
                <el-radio-button value="alert">
                  告警
                </el-radio-button>
                <el-radio-button value="system">
                  系统消息
                </el-radio-button>
                <el-radio-button value="pipeline">
                  进度
                </el-radio-button>
                <el-radio-button value="cd">
                  部署
                </el-radio-button>
              </el-radio-group>
              <el-button size="small" :disabled="!total" @click="handleReadAll">
                全部已读
              </el-button>
              <el-button size="small" :disabled="!total" @click="handleClear">
                清空
              </el-button>
            </div>
          </div>
        </template>

        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="消息为后端持久化的通知历史（告警 / 系统 / 进度 / 部署，时间倒序），刷新或换设备登录后仍保留；点击消息行查看详情。"
          class="mb12"
        />

        <div v-if="!loading && !list.length" class="empty">
          <el-empty description="暂无消息" />
        </div>

        <div
          v-for="item in list"
          :key="item.id"
          class="msg-item"
          :class="[item.type, { unread: !item.is_read }]"
          @click="goDetail(item)"
        >
          <div class="head">
            <el-tag size="small" :type="typeTagType(item.type)">
              {{ typeLabel(item.type) }}
            </el-tag>
            <span v-if="!item.is_read" class="dot" />
            <span class="brief">{{ briefText(item) }}</span>
            <span class="time">{{ timeText(item.created_at) }}</span>
            <el-button size="small" type="danger" text @click.stop="handleDelete(item)">
              删除
            </el-button>
          </div>
        </div>

        <div v-if="total > 0" class="pagination">
          <el-pagination
            v-model:current-page="page"
            v-model:page-size="pageSize"
            :total="total"
            :page-sizes="[10, 20, 50]"
            layout="total, sizes, prev, pager, next"
            background
            @current-change="handlePageChange"
            @size-change="handleSizeChange"
          />
        </div>
      </el-card>
    </template>

    <!-- 移动端：顶部下拉筛选 + 单列卡片 + 简化分页（MobileCardList） -->
    <template v-else>
      <div class="mobile-head">
        <h2 class="mobile-title">
          消息中心
        </h2>
        <div class="mobile-counts">
          <el-tag v-if="alertTotal != null" size="small" type="danger" :disable-transitions="true">{{ alertTotal }} 告警</el-tag>
          <el-tag v-if="systemTotal != null" size="small" type="warning" :disable-transitions="true">{{ systemTotal }} 系统消息</el-tag>
        </div>
      </div>

      <div class="mobile-toolbar">
        <el-select v-model="filter" class="mobile-filter" size="large" aria-label="消息类型筛选">
          <el-option v-for="opt in filterOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
        </el-select>
        <div class="mobile-ops">
          <el-button class="mobile-op-btn" :disabled="!total" @click="handleReadAll">
            全部已读
          </el-button>
          <el-button class="mobile-op-btn" :disabled="!total" @click="handleClear">
            清空
          </el-button>
        </div>
      </div>

      <MobileCardList
        :items="mobileItems"
        :loading="loading"
        :failed="failed"
        :total="total"
        :page="page"
        :page-size="pageSize"
        :actions="mobileActions"
        empty-text="暂无消息"
        @page-change="handleMobilePageChange"
        @retry="load"
        @action="handleMobileAction"
      >
        <template #item="{ item }">
          <div class="msg-card" :class="[item.type, { unread: !item.is_read }]">
            <div class="msg-card-head">
              <el-tag size="small" :type="typeTagType(item.type)">
                {{ typeLabel(item.type) }}
              </el-tag>
              <span v-if="!item.is_read" class="dot" />
              <span class="time">{{ timeText(item.created_at) }}</span>
            </div>
            <div class="msg-card-brief">
              {{ mobileBrief(item) }}
            </div>
          </div>
        </template>
      </MobileCardList>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  .ops {
    display: flex;
    align-items: center;
    gap: 8px;
  }
}
.ml8 {
  margin-left: 8px;
}
.mb12 {
  margin-bottom: 12px;
}
.empty {
  padding: 20px 0;
}
.msg-item {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  padding: 10px 14px;
  margin-bottom: 10px;
  cursor: pointer;
  transition: border-color 0.2s;
  &:hover {
    border-color: var(--el-color-primary-light-5);
  }
  &.alert {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    &:hover {
      border-color: var(--el-color-danger);
    }
  }
  &.unread {
    border-left: 3px solid var(--el-color-primary);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 10px;
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--el-color-danger);
      flex-shrink: 0;
    }
    .brief {
      flex: 1;
      font-size: 13.5px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .time {
      font-size: 12px;
      color: var(--el-text-color-secondary);
      white-space: nowrap;
    }
  }
}
.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

// #region 移动端
.message-mobile {
  padding: 12px;
}
.mobile-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
.mobile-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.mobile-counts {
  display: flex;
  gap: 6px;
}
.mobile-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}
// 筛选改为顶部下拉，触摸目标 ≥44px
.mobile-filter {
  width: 100%;
}
.mobile-ops {
  display: flex;
  gap: 8px;
}
.mobile-op-btn {
  flex: 1;
  min-height: 44px;
  margin: 0;
}
.msg-card {
  .msg-card-head {
    display: flex;
    align-items: center;
    gap: 8px;
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--el-color-danger);
      flex-shrink: 0;
    }
    .time {
      margin-left: auto;
      font-size: 12px;
      color: var(--el-text-color-secondary);
      white-space: nowrap;
    }
  }
  .msg-card-brief {
    margin-top: 6px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
    word-break: break-all;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  &.alert {
    border-left: 3px solid var(--el-color-danger);
    padding-left: 11px;
  }
  &.unread {
    border-left: 3px solid var(--el-color-primary);
    padding-left: 11px;
  }
}
// #endregion
</style>
