<script lang="ts" setup>
/**
 * 部署日志面板（项目详情内嵌，不挂路由）
 * - 入口：项目详情页内嵌；数据来源为既有 CD 执行记录 / 日志 / SSE 接口（本组件不新增接口）
 * - 桌面端：执行记录按钩子分组折叠 + el-table + 标准分页；日志详情 760px 弹窗
 * - 移动端（<992px，useDevice().isMobile）：执行记录单列卡片（MobileCardList）+ 简化分页；
 *   状态筛选收纳为下拉按钮；日志详情全屏、等宽字体、自动滚动可暂停
 * - 实时日志：SSE 主通道，断线或无 token 时以 after_id 增量轮询兜底（逻辑沿用既有实现）
 */
import type { DeployStatus, ExecutionDetailData, ExecutionItem, ExecutionLogItem, ExecutionTrigger, HookItem } from "@@/apis/cd/type"
import type { MobileCardAction, MobileCardField, MobileCardItem, MobileCardStatusMap } from "@@/components/MobileCardList/type"
import { getExecutionApi, listExecutionLogsApi, listExecutionsApi, listHooksApi } from "@@/apis/cd"
import MobileCardList from "@@/components/MobileCardList/index.vue"
import { useDevice } from "@@/composables/useDevice"
import { getToken } from "@@/utils/local-storage"
import { ArrowDown } from "@element-plus/icons-vue"

/** 组件私有 props（被项目详情页 #40 内嵌，本组件不挂路由） */
interface Props {
  /** 当前项目 ID（由详情页传入，用于拉取该项目下的执行记录与钩子列表） */
  projectId: number
}

const props = defineProps<Props>()

/** 设备判定：移动端走卡片 / 全屏日志分支，桌面端保持原布局与交互 */
const { isMobile } = useDevice()

// #region 枚举展示映射（状态 / 触发来源的中文名与 el-tag 颜色）

/** 执行状态展示映射（queued=排队中 / running=运行中 / success=成功 / failed=失败） */
const STATUS_META: Record<DeployStatus, { label: string, type: "info" | "warning" | "success" | "danger" }> = {
  queued: { label: "排队中", type: "info" },
  running: { label: "运行中", type: "warning" },
  success: { label: "成功", type: "success" },
  failed: { label: "失败", type: "danger" }
}

/** 触发来源展示映射（webhook=Webhook 回调 / manual=手动部署 / docker-install=Docker 安装） */
const TRIGGER_META: Record<ExecutionTrigger, string> = {
  "webhook": "Webhook",
  "manual": "手动部署",
  "docker-install": "Docker 安装"
}

/** 是否为执行中状态（queued/running 需要维持实时日志通道） */
function isActiveStatus(status: DeployStatus | null | undefined) {
  return status === "queued" || status === "running"
}

// #endregion

// #region 历史执行列表（钩子筛选 + 状态筛选 + limit/offset 分页）

const PAGE_SIZE = 20

const listLoading = ref(false)

/** 非静默加载失败（仅移动端卡片列表展示失败态与重试入口；桌面端保持原有空态行为） */
const listFailed = ref(false)

/** 当前页执行记录 */
const items = ref<ExecutionItem[]>([])

/** 符合筛选条件的总条数（分页用） */
const total = ref(0)

/** 钩子筛选（null=全部钩子） */
const filterHookId = ref<number | null>(null)

/** 状态筛选（null=全部状态） */
const filterStatus = ref<DeployStatus | null>(null)

/** 当前页码（1 起） */
const page = ref(1)

/** 钩子下拉选项来源（listHooksApi 加载失败时回退为当前页执行记录中出现过的钩子） */
const hookOptions = ref<HookItem[]>([])

/** 钩子筛选下拉选项：优先后端钩子列表，接口不可用时由本页执行记录推导 */
const hookFilterOptions = computed(() => {
  if (hookOptions.value.length) {
    return hookOptions.value.map(h => ({ id: h.id, name: h.name }))
  }
  const seen = new Map<number, string>()
  items.value.forEach((item) => {
    if (!seen.has(item.hook_id)) {
      seen.set(item.hook_id, item.hook_name)
    }
  })
  return Array.from(seen.entries()).map(([id, name]) => ({ id, name }))
})

/** 拉取钩子列表（用于筛选下拉；失败时静默回退到执行记录推导） */
async function loadHooks() {
  try {
    hookOptions.value = await listHooksApi(props.projectId)
  } catch {
    // 拦截器已自动弹错；下拉选项回退为当前页执行记录中出现过的钩子
    hookOptions.value = []
  }
}

/** 拉取执行记录列表；silent 为 true 时静默刷新（失败保留旧数据） */
async function loadExecutions(silent = false) {
  if (!silent) {
    listLoading.value = true
  }
  try {
    const res = await listExecutionsApi(props.projectId, {
      hook_id: filterHookId.value ?? undefined,
      status: filterStatus.value ?? undefined,
      limit: PAGE_SIZE,
      offset: (page.value - 1) * PAGE_SIZE
    })
    items.value = res.items
    total.value = res.total
    listFailed.value = false
  } catch {
    // 拦截器已自动弹错；非静默加载失败时清空列表，静默刷新失败保留旧数据
    if (!silent) {
      items.value = []
      total.value = 0
      listFailed.value = true
    }
  } finally {
    listLoading.value = false
  }
}

/** 钩子筛选变化：归一化空值（clearable 清空时为空串/undefined），回到第 1 页并重拉 */
function onHookFilterChange(value: number | string | null | undefined) {
  filterHookId.value = typeof value === "number" ? value : null
  page.value = 1
  loadExecutions()
}

/** 状态筛选变化：归一化空值（clearable 清空时为空串/undefined），回到第 1 页并重拉 */
function onStatusFilterChange(value: DeployStatus | string | null | undefined) {
  filterStatus.value = typeof value === "string" && value ? (value as DeployStatus) : null
  page.value = 1
  loadExecutions()
}

/** 翻页 */
function onPageChange(next: number) {
  page.value = next
  loadExecutions()
}

/** 手动刷新（清 loading 重拉列表与钩子选项） */
function refresh() {
  loadHooks()
  loadExecutions()
}

/** 按钩子标识分组（组内按记录 ID 倒序展示）；同页跨页的钩子会在相邻页重复出现属分页正常行为 */
const groupedItems = computed(() => {
  const map = new Map<number, { hookName: string, list: ExecutionItem[] }>()
  items.value.forEach((item) => {
    let group = map.get(item.hook_id)
    if (!group) {
      group = { hookName: item.hook_name, list: [] }
      map.set(item.hook_id, group)
    }
    group.list.push(item)
  })
  return Array.from(map.entries()).map(([hookId, group]) => ({
    key: String(hookId),
    hookName: group.hookName,
    list: group.list
  }))
})

/** 当前展开的分组（el-collapse 的 key 列表） */
const activeGroups = ref<string[]>([])

// 新出现的钩子分组默认展开，已手动折叠的保持折叠
watch(groupedItems, (groups) => {
  groups.forEach((group) => {
    if (!activeGroups.value.includes(group.key)) {
      activeGroups.value.push(group.key)
    }
  })
})

// #endregion

// #region 移动端筛选与执行记录卡片（单列、不分钩子分组）

/** 移动端状态筛选按钮文案（当前筛选状态的中文名，未筛选为「全部状态」） */
const mobileStatusLabel = computed(() => (filterStatus.value ? STATUS_META[filterStatus.value].label : "全部状态"))

/** 状态徽标映射：复用桌面端 STATUS_META 的文案与配色，避免两套展示口径 */
const mobileStatusMap = computed<MobileCardStatusMap>(() => {
  const map: MobileCardStatusMap = {}
  const keys = Object.keys(STATUS_META) as DeployStatus[]
  keys.forEach((key) => {
    map[key] = { text: STATUS_META[key].label, type: STATUS_META[key].type }
  })
  return map
})

/** 移动端状态筛选下拉：command 为空串表示「全部状态」，回到第 1 页并重拉 */
function onMobileStatusCommand(command: string | number | object) {
  filterStatus.value = typeof command === "string" && command ? (command as DeployStatus) : null
  page.value = 1
  loadExecutions()
}

/** 移动端卡片行：扁平单列（卡片标题自带钩子名，移动端不再按钩子分组折叠） */
const mobileCardItems = computed<MobileCardItem[]>(() => items.value.map(item => ({ ...item })))

/** 卡片主信息：钩子名 + 执行 ID */
function mobileCardTitle(item: MobileCardItem) {
  const hookName = typeof item.hook_name === "string" && item.hook_name ? item.hook_name : "-"
  return `${hookName} #${item.id}`
}

/** 卡片字段：触发来源 / 镜像与版本 / 开始时间（需求指定的四项信息中状态由徽标承担） */
const mobileCardFields: MobileCardField[] = [
  {
    label: "触发来源",
    getter: item => (TRIGGER_META[item.trigger as ExecutionTrigger] ?? String(item.trigger ?? "-"))
  },
  {
    label: "镜像",
    getter: item => (item.image && item.tag ? `${item.image}:${item.tag}` : String(item.image || "-"))
  },
  {
    label: "时间",
    getter: item => item.started_at || item.finished_at || "-"
  }
]

/** 卡片操作：仅「查看日志」（单按钮占满卡片操作区） */
const mobileCardActions: MobileCardAction[] = [
  { key: "view-log", label: "查看日志" }
]

/** 卡片操作分发：按执行 ID 回查原始记录后打开详情 */
function onCardAction(key: string, item: MobileCardItem) {
  if (key !== "view-log") {
    return
  }
  const row = items.value.find(execution => execution.id === item.id)
  if (row) {
    openDetail(row)
  }
}

// #endregion

// #region 执行详情：实时日志（SSE 主通道 + after_id 增量轮询兜底）

/** SSE 基础地址：与 src/common/utils/event-stream.ts 的 BASE_URL 取法一致（本组件内置实现，不改公共工具） */
const SSE_BASE_URL = import.meta.env.VITE_USE_MOCK === "true" ? "http://127.0.0.1:8001" : import.meta.env.VITE_BASE_URL || ""

/** SSE 兜底轮询间隔（毫秒） */
const POLL_INTERVAL_MS = 3000

/** 详情弹窗显隐 */
const detailVisible = ref(false)

const detailLoading = ref(false)

/** 当前查看的执行详情 */
const detail = ref<ExecutionDetailData | null>(null)

/** 日志行（按时间升序追加渲染） */
const logs = ref<ExecutionLogItem[]>([])

const logLoading = ref(false)

/** 实时通道模式：off=未连接 / sse=SSE 流 / polling=增量轮询兜底 */
const streamMode = ref<"off" | "sse" | "polling">("off")

/** 日志容器 DOM（自动滚动到底用） */
const logBoxRef = ref<HTMLElement | null>(null)

/** 自动滚动开关（移动端详情可暂停/继续；桌面端不展示开关，保持始终自动滚动） */
const autoScroll = ref(true)

/** 已收到的日志行 ID 集合（SSE 与轮询兜底可能重叠，按行 ID 去重） */
const seenLogIds = new Set<number>()

/** 当前打开详情的执行记录 ID（异步回调归属校验用，防止弹窗已切换/关闭后旧回调写脏数据） */
let activeExecutionId: number | null = null

/** 当前 EventSource 实例（组件私有 SSE 封装，不走公共 event-stream.ts） */
let streamSource: EventSource | null = null

/** 兜底轮询定时器 */
let pollTimer: ReturnType<typeof setTimeout> | null = null

/** 日志容器滚动到底部（暂停自动滚动时不跟随新日志，避免打断用户回看） */
function scrollToBottom() {
  if (!autoScroll.value) {
    return
  }
  nextTick(() => {
    const el = logBoxRef.value
    if (el && autoScroll.value) {
      el.scrollTop = el.scrollHeight
    }
  })
}

/** 切换自动滚动：恢复时立即回到底部，便于继续跟随最新输出 */
function toggleAutoScroll() {
  autoScroll.value = !autoScroll.value
  if (autoScroll.value) {
    scrollToBottom()
  }
}

/** 追加一条日志（带行 ID 去重；纯文本行分配负数合成 ID） */
function appendLog(row: ExecutionLogItem) {
  if (row.id > 0 && seenLogIds.has(row.id)) {
    return
  }
  if (row.id > 0) {
    seenLogIds.add(row.id)
  }
  logs.value.push(row)
  scrollToBottom()
}

/** 解析 SSE data 字段：优先 JSON 对象，失败时回退为纯文本行 */
function parseEventData<T>(raw: string | null): T | string | null {
  if (!raw) {
    return null
  }
  try {
    return JSON.parse(raw) as T
  } catch {
    return raw
  }
}

/** 规整 SSE log 事件为日志行：契约定义为单行日志（兼容对象与纯文本两种载荷） */
function toLogItem(data: ExecutionLogItem | string | null): ExecutionLogItem | null {
  if (data === null) {
    return null
  }
  if (typeof data === "string") {
    return { id: -logs.value.length - 1, line: data, level: "info", created_at: "" }
  }
  if (typeof data.line !== "string") {
    return null
  }
  return {
    id: typeof data.id === "number" ? data.id : -logs.value.length - 1,
    line: data.line,
    level: data.level === "error" ? "error" : "info",
    created_at: typeof data.created_at === "string" ? data.created_at : ""
  }
}

/** 规整 SSE status 事件为执行状态（契约定义为执行状态变化，兼容 { id, status } 对象与纯文本两种载荷） */
function toStatus(data: { id?: number, status?: string } | string | null): DeployStatus | null {
  if (data === null) {
    return null
  }
  if (typeof data === "string") {
    return (["queued", "running", "success", "failed"] as const).includes(data as DeployStatus) ? (data as DeployStatus) : null
  }
  if (typeof data.status === "string" && (["queued", "running", "success", "failed"] as const).includes(data.status as DeployStatus)) {
    return data.status as DeployStatus
  }
  return null
}

/** 状态事件同步：更新详情与列表中同一条执行记录的状态（执行状态变化实时更新列表） */
function applyStatusChange(executionId: number, status: DeployStatus) {
  if (detail.value && detail.value.id === executionId) {
    detail.value.status = status
  }
  const row = items.value.find(item => item.id === executionId)
  if (row) {
    row.status = status
  }
}

/** 已拉取到的最大日志行 ID（0=尚无，用于 after_id 增量拉取） */
function lastLogId() {
  for (let i = logs.value.length - 1; i >= 0; i -= 1) {
    if (logs.value[i].id > 0) {
      return logs.value[i].id
    }
  }
  return 0
}

/** 增量拉取一轮日志（兜底轮询与收尾补拉共用；返回是否取到新行） */
async function pollLogsOnce(executionId: number) {
  const last = lastLogId()
  try {
    const rows = await listExecutionLogsApi(executionId, last ? { after_id: last } : undefined)
    rows.forEach(appendLog)
    return rows.length > 0
  } catch {
    // 拦截器已自动弹错；本轮失败等待下一轮重试
    return false
  }
}

/** 兜底轮询循环：断线或无法建立 SSE 时以 after_id 增量拉取；执行结束后补拉一轮再停止 */
function startPolling(executionId: number) {
  if (streamMode.value === "polling" || activeExecutionId !== executionId) {
    return
  }
  streamMode.value = "polling"
  const tick = async () => {
    if (activeExecutionId !== executionId) {
      return
    }
    await pollLogsOnce(executionId)
    if (detail.value && detail.value.id === executionId && !isActiveStatus(detail.value.status)) {
      // 执行已结束：最后补拉一轮（终态日志可能晚于状态事件落库），随后停止
      setTimeout(async () => {
        if (activeExecutionId === executionId) {
          await pollLogsOnce(executionId)
          stopStream()
        }
      }, POLL_INTERVAL_MS)
      return
    }
    pollTimer = setTimeout(tick, POLL_INTERVAL_MS)
  }
  pollTimer = setTimeout(tick, POLL_INTERVAL_MS)
}

/** 建立执行日志 SSE 流（GET /v1/cd/executions/{id}/stream?token=<JWT>，事件 log/status/heartbeat） */
function startStream(executionId: number) {
  const token = getToken()
  if (!token) {
    // 无 token 无法鉴权建流，直接走增量轮询兜底
    startPolling(executionId)
    return
  }
  stopStream()
  const source = new EventSource(`${SSE_BASE_URL}/v1/cd/executions/${executionId}/stream?token=${encodeURIComponent(token)}`)
  streamSource = source

  source.onopen = () => {
    // SSE 建流成功：切换回主通道并停掉兜底轮询
    if (activeExecutionId === executionId) {
      streamMode.value = "sse"
      if (pollTimer) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
    }
  }

  // log 事件：单行日志追加渲染
  source.addEventListener("log", (event) => {
    if (activeExecutionId !== executionId) {
      return
    }
    const item = toLogItem(parseEventData<ExecutionLogItem>((event as MessageEvent).data))
    if (item) {
      appendLog(item)
    }
  })

  // status 事件：执行状态变化，同步详情与列表
  source.addEventListener("status", (event) => {
    if (activeExecutionId !== executionId) {
      return
    }
    const status = toStatus(parseEventData<{ id?: number, status?: string }>((event as MessageEvent).data))
    if (status) {
      applyStatusChange(executionId, status)
    }
  })

  // heartbeat：保活事件，无需处理
  source.addEventListener("heartbeat", () => {})

  source.onerror = () => {
    if (activeExecutionId !== executionId) {
      return
    }
    // 服务端正常收尾或连接不可恢复（readyState=CLOSED）时切换到增量轮询兜底；
    // CONNECTING 状态下 EventSource 自带自动重连，无需干预
    if (source.readyState === EventSource.CLOSED) {
      streamSource = null
      if (isActiveStatus(detail.value?.status)) {
        startPolling(executionId)
      } else {
        // 执行已结束：SSE 关闭后补拉一轮 after_id，避免终态日志晚于状态事件落库而丢失
        pollLogsOnce(executionId)
        streamMode.value = "off"
      }
    }
  }
}

/** 停止实时通道（关闭 SSE 与兜底轮询定时器） */
function stopStream() {
  if (streamSource) {
    streamSource.close()
    streamSource = null
  }
  if (pollTimer) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
  streamMode.value = "off"
}

/** 初次加载日志历史：循环 after_id 增量拉取直到取完（单次上限 200 行） */
async function loadAllLogs(executionId: number) {
  logLoading.value = true
  try {
    for (let round = 0; round < 50; round += 1) {
      const last = lastLogId()
      const rows = await listExecutionLogsApi(executionId, last ? { after_id: last, limit: 200 } : { limit: 200 })
      rows.forEach(appendLog)
      if (rows.length < 200) {
        break
      }
    }
  } finally {
    logLoading.value = false
  }
}

/** 打开某次执行详情弹窗并接入实时日志 */
async function openDetail(row: ExecutionItem) {
  detailVisible.value = true
  stopStream()
  detail.value = null
  logs.value = []
  seenLogIds.clear()
  autoScroll.value = true
  activeExecutionId = row.id
  detailLoading.value = true
  try {
    detail.value = await getExecutionApi(row.id)
    await loadAllLogs(row.id)
    if (activeExecutionId === row.id) {
      // 执行中的记录接入 SSE 实时流（失败自动降级轮询）；已结束的记录仅展示历史日志
      if (isActiveStatus(detail.value.status)) {
        startStream(row.id)
      } else {
        streamMode.value = "off"
      }
    }
  } catch {
    // 拦截器已自动弹错；保留弹窗供用户关闭或重试
  } finally {
    detailLoading.value = false
  }
}

/** 详情弹窗关闭后：停实时通道并静默刷新列表（吸收弹窗期间的状态/新执行变化） */
function onDetailClosed() {
  stopStream()
  activeExecutionId = null
  detail.value = null
  logs.value = []
  seenLogIds.clear()
  autoScroll.value = true
  loadExecutions(true)
}

// #endregion

// 项目 ID 变化（详情页路由复用组件时）：重置筛选并重拉
watch(() => props.projectId, () => {
  filterHookId.value = null
  filterStatus.value = null
  page.value = 1
  refresh()
})

onMounted(() => refresh())

onBeforeUnmount(() => {
  stopStream()
})
</script>

<template>
  <el-card shadow="never">
    <template #header>
      <!-- 移动端：标题 + 刷新；钩子筛选与状态下拉放在卡片内容区首行 -->
      <div v-if="isMobile" class="panel-header panel-header--mobile">
        <span class="panel-title">部署日志</span>
        <el-button size="small" class="mobile-refresh-btn" :loading="listLoading" @click="refresh">
          刷新
        </el-button>
      </div>
      <div v-else class="panel-header">
        <span>部署日志</span>
        <div class="panel-filters">
          <el-select v-model="filterHookId" clearable placeholder="全部钩子" class="filter-select" @change="onHookFilterChange">
            <el-option v-for="hook in hookFilterOptions" :key="hook.id" :label="hook.name" :value="hook.id" />
          </el-select>
          <el-select v-model="filterStatus" clearable placeholder="全部状态" class="filter-select" @change="onStatusFilterChange">
            <el-option v-for="(meta, status) in STATUS_META" :key="status" :label="meta.label" :value="status" />
          </el-select>
          <el-button size="small" :loading="listLoading" @click="refresh">
            刷新
          </el-button>
        </div>
      </div>
    </template>

    <!-- 移动端筛选：钩子全宽下拉 + 状态筛选收纳为下拉按钮 -->
    <div v-if="isMobile" class="mobile-filters">
      <el-select
        v-model="filterHookId"
        clearable
        placeholder="全部钩子"
        class="mobile-hook-select"
        @change="onHookFilterChange"
      >
        <el-option v-for="hook in hookFilterOptions" :key="hook.id" :label="hook.name" :value="hook.id" />
      </el-select>
      <el-dropdown trigger="click" class="mobile-status-dropdown" @command="onMobileStatusCommand">
        <el-button class="mobile-status-btn">
          {{ mobileStatusLabel }}
          <el-icon class="mobile-status-caret">
            <ArrowDown />
          </el-icon>
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="" :disabled="filterStatus === null">
              全部状态
            </el-dropdown-item>
            <el-dropdown-item v-for="(meta, status) in STATUS_META" :key="status" :command="status" :disabled="filterStatus === status">
              {{ meta.label }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>

    <!-- 移动端：执行记录单列卡片（状态徽标 / 触发来源 / image:tag / 时间，分页简化为上一页/页码/下一页 + 总数） -->
    <MobileCardList
      v-if="isMobile"
      :items="mobileCardItems"
      :loading="listLoading"
      :failed="listFailed"
      :total="total"
      :page="page"
      :page-size="PAGE_SIZE"
      :title-getter="mobileCardTitle"
      status-key="status"
      :status-map="mobileStatusMap"
      :fields="mobileCardFields"
      :actions="mobileCardActions"
      empty-text="暂无执行记录"
      @page-change="onPageChange"
      @retry="refresh"
      @action="onCardAction"
    />

    <!-- 桌面端：按钩子标识分组的执行列表（保持原有布局与分页） -->
    <template v-else>
      <el-collapse v-if="groupedItems.length" v-model="activeGroups">
        <el-collapse-item v-for="group in groupedItems" :key="group.key" :name="group.key">
          <template #title>
            <span class="group-title">{{ group.hookName }}</span>
            <span class="group-count">（{{ group.list.length }} 条）</span>
          </template>
          <el-table :data="group.list" size="small" border>
            <el-table-column prop="id" label="ID" width="70" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag size="small" :type="STATUS_META[row.status as DeployStatus].type">
                  {{ STATUS_META[row.status as DeployStatus].label }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="触发来源" width="110">
              <template #default="{ row }">
                {{ TRIGGER_META[row.trigger as ExecutionTrigger] }}
              </template>
            </el-table-column>
            <el-table-column label="镜像 / 版本" min-width="180">
              <template #default="{ row }">
                {{ row.image }}:{{ row.tag }}
              </template>
            </el-table-column>
            <el-table-column prop="started_at" label="开始时间" min-width="160" />
            <el-table-column prop="finished_at" label="结束时间" min-width="160" />
            <el-table-column prop="source_ip" label="来源 IP" min-width="130">
              <template #default="{ row }">
                {{ row.source_ip || "-" }}
              </template>
            </el-table-column>
            <el-table-column label="操作" width="100" fixed="right">
              <template #default="{ row }">
                <el-button size="small" link type="primary" @click="openDetail(row as ExecutionItem)">
                  查看日志
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-collapse-item>
      </el-collapse>
      <el-empty v-else-if="!listLoading" description="暂无执行记录" />

      <el-pagination
        class="pagination"
        layout="total, prev, pager, next"
        :total="total"
        :page-size="PAGE_SIZE"
        :current-page="page"
        hide-on-single-page
        @current-change="onPageChange"
      />
    </template>
  </el-card>

  <!-- 单次执行详情：实时日志输出（移动端全屏查看） -->
  <el-dialog
    v-model="detailVisible"
    :title="`执行日志 - ${detail?.hook_name ?? ''} #${detail?.id ?? ''}`"
    :width="isMobile ? '100%' : '760px'"
    :fullscreen="isMobile"
    class="deploy-log-dialog"
    destroy-on-close
    @closed="onDetailClosed"
  >
    <div v-loading="detailLoading">
      <el-descriptions v-if="detail" :column="isMobile ? 1 : 3" size="small" border class="detail-desc" :class="{ 'detail-desc--mobile': isMobile }">
        <el-descriptions-item label="状态">
          <el-tag size="small" :type="STATUS_META[detail.status].type">
            {{ STATUS_META[detail.status].label }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="触发来源">
          {{ TRIGGER_META[detail.trigger] }}
        </el-descriptions-item>
        <el-descriptions-item v-if="!isMobile" label="来源 IP">
          {{ detail.source_ip || "-" }}
        </el-descriptions-item>
        <el-descriptions-item label="镜像 / 版本" :span="isMobile ? 1 : 2">
          {{ detail.image }}:{{ detail.tag }}
        </el-descriptions-item>
        <el-descriptions-item label="实时通道">
          <el-tag v-if="streamMode === 'sse'" size="small" type="success">
            SSE 流
          </el-tag>
          <el-tag v-else-if="streamMode === 'polling'" size="small" type="warning">
            轮询兜底
          </el-tag>
          <el-tag v-else size="small" type="info">
            已断开
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="开始时间">
          {{ detail.started_at || "-" }}
        </el-descriptions-item>
        <el-descriptions-item label="结束时间" :span="isMobile ? 1 : 2">
          {{ detail.finished_at || "-" }}
        </el-descriptions-item>
      </el-descriptions>

      <!-- 移动端：自动滚动开关（暂停后新日志不再强制拉到底部） -->
      <div v-if="isMobile" class="mobile-log-bar">
        <span class="mobile-log-state">
          {{ autoScroll ? "自动滚动中" : "自动滚动已暂停" }}
        </span>
        <el-button size="small" plain class="mobile-log-toggle" @click="toggleAutoScroll">
          {{ autoScroll ? "暂停滚动" : "继续滚动" }}
        </el-button>
      </div>

      <!-- 日志输出区：等宽字体；level=error 的行有红色可辨识样式 -->
      <div ref="logBoxRef" class="log-box" :class="{ 'log-box--mobile': isMobile }">
        <div
          v-for="(logItem, index) in logs"
          :key="logItem.id > 0 ? logItem.id : `synthetic-${index}`"
          class="log-line"
          :class="{ 'log-line--error': logItem.level === 'error' }"
        >
          {{ logItem.line }}
        </div>
        <div v-if="!logLoading && !logs.length" class="log-empty">
          暂无日志
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<style lang="scss" scoped>
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.panel-header--mobile {
  gap: 8px;
}
.panel-filters {
  display: flex;
  gap: 8px;
  align-items: center;
}
.panel-title {
  font-size: 16px;
  font-weight: 600;
}
/* #region 移动端筛选 */
.mobile-filters {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 12px;
}
/* 移动端钩子下拉占满剩余宽度，状态下拉为固定文案按钮 */
.mobile-hook-select {
  flex: 1;
  min-width: 0;

  :deep(.el-select__wrapper) {
    min-height: 44px;
  }
}
.mobile-refresh-btn {
  min-height: 44px;
}
.mobile-status-btn {
  min-height: 44px;
  padding: 0 12px;
}
.mobile-status-caret {
  margin-left: 4px;
}
/* #endregion */
.filter-select {
  width: 140px;
}
.group-title {
  font-weight: 600;
}
.group-count {
  margin-left: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.pagination {
  margin-top: 12px;
  justify-content: flex-end;
}
.log-box {
  height: 360px;
  margin-top: 12px;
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
/* 移动端详情：标签列不换行，避免「触发来源」被压成两行 */
.detail-desc--mobile {
  :deep(.el-descriptions__label) {
    min-width: 88px;
    white-space: nowrap;
  }
}
/* 移动端全屏详情：剩余高度全部留给日志区，等宽字体；dvh 兼容移动浏览器地址栏 */
.log-box--mobile {
  height: calc(100vh - 380px);
  min-height: 220px;
}
@supports (height: 100dvh) {
  .log-box--mobile {
    height: calc(100dvh - 380px);
  }
}
/* #region 移动端日志工具栏 */
.mobile-log-bar {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
}
.mobile-log-state {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.mobile-log-toggle {
  min-height: 44px;
}
/* #endregion */
.log-line--error {
  color: var(--el-color-danger);
  font-weight: 600;
}
.log-empty {
  padding: 24px 0;
  color: var(--el-text-color-secondary);
  text-align: center;
}
</style>
