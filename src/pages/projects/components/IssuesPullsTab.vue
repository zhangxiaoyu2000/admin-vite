<script lang="ts" setup>
/**
 * 项目 Issue / PR 聚合页签（项目详情内嵌，不挂路由）
 * - 入口：项目详情页签（#105 挂载）；props 仅 projectId，内部自取数据并维护 loading / 空态 / 失败重试
 * - 数据：全部走 platform API 封装（repos / issues / pulls 列表与详情），不直连 GitHub
 * - 交互：仓库下拉（默认第一个）+ Issues / Pulls 子视图 + 状态筛选（open/closed）+ limit/offset 分页（默认 20）
 * - GitHub：无仓库时提供「连接 GitHub / 授权仓库」入口；选中仓库后可「同步数据」并提示 issues/pulls 数量，
 *   同步失败展示后端 detail；空态区分「尚未同步」与「仓库暂无 Issue/PR」
 * - 详情：抽屉展示正文（markdown 渲染）、标签 / 指派人 / 状态、PR checks、关联 Agent 状态（role/state）
 * - 移动端：列表切换为单列卡片（MobileCardList），详情抽屉全屏
 */
import type { ProjectRepoItem, RepoIssueDetailItem, RepoIssueItem, RepoIssueState, RepoPullCheckItem, RepoPullDetailItem, RepoPullItem } from "@@/apis/platform/type"
import type { MobileCardAction, MobileCardField, MobileCardItem, MobileCardStatusMap } from "@@/components/MobileCardList/type"
import { getGithubInstallUrlApi, getRepoIssueApi, getRepoPullApi, listProjectReposApi, listRepoIssuesApi, listRepoPullsApi, syncProjectRepoApi, syncProjectReposApi } from "@@/apis/platform"
import MobileCardList from "@@/components/MobileCardList/index.vue"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"
import { checkPermission } from "@@/utils/permission"
import { WarningFilled } from "@element-plus/icons-vue"
import MarkdownIt from "markdown-it"

/** 组件私有 props（由项目详情页传入） */
interface Props {
  /** 当前项目 ID（用于拉取仓库、Issue、PR 数据） */
  projectId: number
}

const props = defineProps<Props>()

/** 跳转项目目录页编辑项目以绑定仓库（复用 ProjectDialog） */
const router = useRouter()

function goBindRepo() {
  router.push({ path: "/projects", query: { editProject: String(props.projectId) } })
}

/** 是否有权管理仓库绑定与同步（无权限仅只读浏览） */
const canOperate = computed(() => checkPermission(["admin", "cd:manage"]))

/** 连接 GitHub 跳转 loading */
const connecting = ref(false)

/** 调 install-url 后在当前窗口跳转 GitHub App 安装页（空态与授权失效时使用） */
async function connectGithub() {
  if (connecting.value) {
    return
  }
  connecting.value = true
  try {
    const result = await getGithubInstallUrlApi(props.projectId)
    if (!result.url) {
      ElMessage.warning("未获取到 GitHub 授权地址，请稍后重试")
      return
    }
    window.location.href = result.url
  } catch {
    // 拦截器已提示（如 App 未配置 400、无权限 403），停留当前页供用户重试
  } finally {
    connecting.value = false
  }
}

/** 设备判定：移动端走卡片列表 + 全屏抽屉 */
const { isMobile } = useDevice()

/** 子视图：Issue / Pull Request */
type RepoTabView = "issues" | "pulls"

/** 列表行（PR 行在 Issue 字段基础上额外含 head_sha / mergeable） */
type RepoRow = RepoIssueItem | RepoPullItem

/** 表格 / 卡片行（el-table 插槽 row 为宽松类型，本组件按字段判定后取值） */
type RowLike = Record<string, any>

/** 单页条数（契约 limit/offset，默认 20） */
const PAGE_SIZE = 20

/** 状态筛选选项（契约 state=open|closed，文案统一中文） */
const STATE_OPTIONS: Array<{ label: string, value: RepoIssueState }> = [
  { label: "打开", value: "open" },
  { label: "已关闭", value: "closed" }
]

/** 状态展示映射（Issue/PR 的 state 字段） */
const STATE_META: Record<RepoIssueState, { label: string, type: "success" | "info" }> = {
  open: { label: "打开", type: "success" },
  closed: { label: "已关闭", type: "info" }
}

/** 移动端状态徽标映射（与桌面端 STATE_META 同口径） */
const mobileStatusMap: MobileCardStatusMap = {
  open: { text: STATE_META.open.label, type: STATE_META.open.type },
  closed: { text: STATE_META.closed.label, type: STATE_META.closed.type }
}

// #region markdown 渲染（详情正文快照）

/** markdown 渲染器：html:false 关闭原始 HTML，避免注入；breaks 保留换行 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true
})

const defaultLinkOpen = md.renderer.rules.link_open
  || ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

// 外链统一新窗口打开并带 noopener
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet("target", "_blank")
  tokens[idx].attrSet("rel", "noopener noreferrer")
  return defaultLinkOpen(tokens, idx, options, env, self)
}

/** 渲染详情正文（空正文返回空串，模板按空态展示） */
function renderBody(body?: string) {
  return body ? md.render(body) : ""
}

// #endregion

// #region 仓库与子视图

/** 仓库列表 */
const repos = ref<ProjectRepoItem[]>([])

const repoLoading = ref(false)

/** 仓库列表加载失败（展示失败态与重试入口） */
const repoFailed = ref(false)

/** 当前选中的仓库 ID（默认第一个仓库） */
const repoId = ref<number | null>(null)

/** 当前选中仓库（用于顶部仓库小面板） */
const currentRepo = computed(() => repos.value.find(repo => repo.repo_id === repoId.value) ?? null)

/** 本次会话内已确认存在快照的仓库 ID（用于区分「尚未同步」与「仓库暂无 Issue/PR」；契约未返回 last_sync_at） */
const syncedRepoIds = ref<number[]>([])

/** 标记仓库已同步（列表返回数据或同步成功时） */
function markRepoSynced(repoId: number) {
  if (!syncedRepoIds.value.includes(repoId)) {
    syncedRepoIds.value = [...syncedRepoIds.value, repoId]
  }
}

/** 当前仓库是否已有同步结果 */
function isRepoCurrentSynced(repoId: number | null) {
  return repoId !== null && syncedRepoIds.value.includes(repoId)
}

/** 当前子视图 */
const view = ref<RepoTabView>("issues")

/** 状态筛选（默认 open） */
const stateFilter = ref<RepoIssueState>("open")

/** 是否 PR 行（PR 独有 head_sha 字段） */
function isPullRow(row: RowLike): row is RepoPullItem {
  return "head_sha" in row
}

/** PR 行的 head_sha（非 PR 行返回空串） */
function pullHeadSha(row: RowLike) {
  return isPullRow(row) ? row.head_sha : ""
}

/** PR 行的 mergeable（非 PR 行返回 null） */
function pullMergeable(row: RowLike) {
  return isPullRow(row) ? row.mergeable : null
}

/** 数组字段展示：空数组或非数组时返回「-」 */
function joinList(value: unknown) {
  return Array.isArray(value) && value.length ? value.join(", ") : "-"
}

// #endregion

// #region 列表（状态筛选 + limit/offset 分页 + 加载/空态/失败重试）

/** 当前页条目 */
const items = ref<RepoRow[]>([])

/** 符合筛选条件的总条数 */
const total = ref(0)

/** 当前页码（1 起） */
const page = ref(1)

const listLoading = ref(false)

/** 列表加载失败（展示失败态与重试入口） */
const listFailed = ref(false)

/** 拉取当前仓库对应视图的列表 */
async function loadList() {
  if (repoId.value === null) {
    items.value = []
    total.value = 0
    return
  }
  const currentRepoId = repoId.value
  listLoading.value = true
  try {
    const params = {
      state: stateFilter.value,
      limit: PAGE_SIZE,
      offset: (page.value - 1) * PAGE_SIZE
    }
    if (view.value === "issues") {
      const res = await listRepoIssuesApi(props.projectId, currentRepoId, params)
      items.value = res.items
      total.value = res.total
    } else {
      const res = await listRepoPullsApi(props.projectId, currentRepoId, params)
      items.value = res.items
      total.value = res.total
    }
    if (total.value > 0) {
      markRepoSynced(currentRepoId)
    }
    listFailed.value = false
  } catch {
    // 拦截器已自动弹错；清空列表并展示失败重试入口
    items.value = []
    total.value = 0
    listFailed.value = true
  } finally {
    listLoading.value = false
  }
}

/** 空态文案：区分尚未同步与仓库暂无数据 */
const listEmptyText = computed(() => {
  if (repoId.value !== null && !isRepoCurrentSynced(repoId.value)) {
    return "尚未同步，请点击「同步数据」拉取数据"
  }
  return view.value === "issues" ? "仓库暂无 Issue" : "仓库暂无 PR"
})

/** 拉取仓库列表；成功后默认选中第一个仓库（尽量保留当前选择）并拉取列表 */
async function loadRepos() {
  repoLoading.value = true
  repoFailed.value = false
  try {
    repos.value = await listProjectReposApi(props.projectId)
    const keep = repos.value.find(repo => repo.repo_id === repoId.value)
    repoId.value = keep ? keep.repo_id : (repos.value[0]?.repo_id ?? null)
    page.value = 1
    if (repoId.value === null) {
      items.value = []
      total.value = 0
    } else {
      await loadList()
    }
  } catch {
    // 拦截器已自动弹错；仓库加载失败时整块展示失败重试
    repos.value = []
    repoId.value = null
    items.value = []
    total.value = 0
    repoFailed.value = true
  } finally {
    repoLoading.value = false
  }
}

/** 切换仓库：回到第 1 页并重拉列表 */
function onRepoChange() {
  syncError.value = ""
  page.value = 1
  loadList()
}

/** 同步仓库列表（从项目仓库配置与 GitHub App 重新同步，P0-03） */
const repoSyncing = ref(false)

async function syncRepos() {
  if (repoSyncing.value) return
  repoSyncing.value = true
  try {
    await syncProjectReposApi(props.projectId)
    ElMessage.success("仓库已同步")
    await loadRepos()
  } catch {
    // 拦截器已统一提示（如未登记 GitHub App installation）
  } finally {
    repoSyncing.value = false
  }
}

/** 同步数据失败原因（后端 detail，避免只显示裸 502） */
const syncError = ref("")

/** 拉取当前仓库的 Issue/PR 快照（需要 GitHub App 凭证） */
const snapshotSyncing = ref(false)

async function syncSnapshots() {
  if (repoId.value === null || snapshotSyncing.value) return
  const currentRepoId = repoId.value
  snapshotSyncing.value = true
  syncError.value = ""
  try {
    const result = await syncProjectRepoApi(props.projectId, currentRepoId)
    ElMessage.success(`已同步 ${result.issues} 个 Issue、${result.pulls} 个 PR`)
    markRepoSynced(currentRepoId)
    page.value = 1
    await loadList()
  } catch (error) {
    // 拦截器已弹错；502 会把后端 detail 覆盖成「网关错误」，这里补充展示原始 detail（如授权失效）
    syncError.value = errorDetail(error) || "同步失败，请稍后重试"
  } finally {
    snapshotSyncing.value = false
  }
}

/** 提取后端错误 detail（FastAPI { detail }，兼容字符串与 { message }） */
function errorDetail(error: unknown) {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (typeof detail === "string") {
    return detail
  }
  if (detail && typeof detail === "object" && typeof (detail as { message?: unknown }).message === "string") {
    return (detail as { message: string }).message
  }
  return ""
}

/** 切换 Issue / Pulls 子视图：回到第 1 页并重拉列表 */
function onViewChange() {
  syncError.value = ""
  page.value = 1
  loadList()
}

/** 切换状态筛选：回到第 1 页并重拉列表 */
function onStateChange() {
  syncError.value = ""
  page.value = 1
  loadList()
}

/** 翻页 */
function onPageChange(next: number) {
  page.value = next
  loadList()
}

/** 手动刷新列表 */
function refreshList() {
  syncError.value = ""
  loadList()
}

// #endregion

// #region 详情抽屉

/** 抽屉显隐 */
const detailVisible = ref(false)

const detailLoading = ref(false)

/** 详情加载失败（抽屉内展示失败态与重试入口） */
const detailFailed = ref(false)

/** 当前详情（Issue / PR 详情；正文、checks、agent 为附加字段） */
const detail = ref<RepoIssueDetailItem | RepoPullDetailItem | null>(null)

/** 当前打开的编号 */
const activeNumber = ref<number | null>(null)

/** 当前详情所属视图（抽屉重试时按打开时的视图取接口） */
const detailView = ref<RepoTabView>("issues")

/** 是否 PR 详情 */
const isPullDetail = computed(() => detailView.value === "pulls")

/** 抽屉标题 */
const detailTitle = computed(() => {
  const kind = isPullDetail.value ? "PR" : "Issue"
  return activeNumber.value === null ? `详情 - ${kind}` : `#${activeNumber.value} - ${kind}`
})

/** PR 详情的 checks 列表（Issue 详情为空） */
const detailChecks = computed<RepoPullCheckItem[]>(() => {
  if (!isPullDetail.value || !detail.value) {
    return []
  }
  return (detail.value as RepoPullDetailItem).checks
})

/** check 结论 / 状态的标签配色 */
function checkTagType(value: string) {
  if (value === "success") {
    return "success" as const
  }
  if (value === "failure" || value === "timed_out" || value === "cancelled") {
    return "danger" as const
  }
  return "info" as const
}

/** 拉取当前编号的详情 */
async function loadDetail() {
  if (repoId.value === null || activeNumber.value === null) {
    return
  }
  detailLoading.value = true
  detailFailed.value = false
  try {
    if (detailView.value === "issues") {
      detail.value = await getRepoIssueApi(props.projectId, repoId.value, activeNumber.value)
    } else {
      detail.value = await getRepoPullApi(props.projectId, repoId.value, activeNumber.value)
    }
  } catch {
    // 拦截器已自动弹错；抽屉内展示失败态，可重试或关闭
    detail.value = null
    detailFailed.value = true
  } finally {
    detailLoading.value = false
  }
}

/** 点击列表行打开详情抽屉 */
function openDetail(row: RowLike) {
  detailView.value = view.value
  activeNumber.value = row.number
  detail.value = null
  detailFailed.value = false
  detailVisible.value = true
  loadDetail()
}

// #endregion

// #region 移动端卡片（单列、不分仓库分组）

/** 卡片行：直接展开列表字段，供 MobileCardList 按 getter 取值 */
const mobileCardItems = computed<MobileCardItem[]>(() => items.value.map(row => ({ ...row })))

/** 卡片主信息：#编号 + 标题 */
function mobileCardTitle(item: MobileCardItem) {
  return `#${item.number} ${item.title}`
}

/** 卡片字段：标签 / 指派人 / 更新时间；PR 追加 head_sha 与 mergeable */
const mobileCardFields = computed<MobileCardField[]>(() => {
  const fields: MobileCardField[] = [
    { label: "标签", getter: item => joinList(item.labels) },
    { label: "指派人", getter: item => joinList(item.assignees) },
    { label: "更新时间", getter: item => formatDateTime(String(item.updated_at ?? "")) }
  ]
  if (view.value === "pulls") {
    fields.push(
      { label: "head_sha", getter: item => String(item.head_sha || "-") },
      { label: "可合并", getter: item => (item.mergeable ? "是" : "否") }
    )
  }
  return fields
})

/** 卡片操作：仅「查看详情」 */
const mobileCardActions: MobileCardAction[] = [
  { key: "detail", label: "查看详情" }
]

/** 卡片操作分发：按编号回查原始行后打开详情 */
function onCardAction(key: string, item: MobileCardItem) {
  if (key !== "detail") {
    return
  }
  const row = items.value.find(candidate => candidate.number === item.number)
  if (row) {
    openDetail(row)
  }
}

// #endregion

// 项目 ID 变化（详情页路由复用组件时）：重置选择与筛选后重拉
watch(() => props.projectId, () => {
  repoId.value = null
  view.value = "issues"
  stateFilter.value = "open"
  page.value = 1
  syncedRepoIds.value = []
  syncError.value = ""
  detailVisible.value = false
  detail.value = null
  loadRepos()
})

onMounted(() => loadRepos())
</script>

<template>
  <div class="issues-pulls-tab">
    <!-- 仓库选择 + 子视图 + 状态筛选 -->
    <div class="toolbar">
      <el-select
        v-model="repoId"
        class="repo-select"
        placeholder="选择仓库"
        :loading="repoLoading"
        :disabled="repoFailed || !repos.length"
        @change="onRepoChange"
      >
        <el-option
          v-for="repo in repos"
          :key="repo.repo_id"
          :label="repo.full_name"
          :value="repo.repo_id"
        />
      </el-select>

      <el-radio-group v-model="view" class="view-switch" @change="onViewChange">
        <el-radio-button value="issues">
          Issue
        </el-radio-button>
        <el-radio-button value="pulls">
          PR
        </el-radio-button>
      </el-radio-group>

      <el-radio-group v-model="stateFilter" class="state-switch" @change="onStateChange">
        <el-radio-button v-for="option in STATE_OPTIONS" :key="option.value" :value="option.value">
          {{ option.label }}
        </el-radio-button>
      </el-radio-group>

      <el-button v-if="canOperate" class="refresh-btn" :loading="repoSyncing" @click="syncRepos">
        同步仓库
      </el-button>
      <el-button v-if="canOperate && currentRepo" class="refresh-btn" :loading="snapshotSyncing" @click="syncSnapshots">
        同步数据
      </el-button>
      <el-button class="refresh-btn" :loading="listLoading" @click="refreshList">
        刷新
      </el-button>
    </div>

    <!-- 同步失败：展示后端 detail（如 GitHub 授权已失效） -->
    <el-alert
      v-if="syncError"
      class="sync-error"
      type="error"
      show-icon
      title="同步失败"
      :description="syncError"
      @close="syncError = ''"
    />

    <!-- 仓库小面板：展示当前仓库全名、默认分支与私有标识 -->
    <div v-if="currentRepo" class="repo-meta">
      <span class="repo-name">{{ currentRepo.full_name }}</span>
      <span class="repo-meta-item">默认分支 {{ currentRepo.default_branch }}</span>
      <el-tag size="small" :type="currentRepo.private ? 'warning' : 'success'" effect="plain">
        {{ currentRepo.private ? "私有仓库" : "公开仓库" }}
      </el-tag>
      <el-tag v-if="canOperate && !isRepoCurrentSynced(currentRepo.repo_id)" size="small" type="info" effect="plain">
        尚未同步
      </el-tag>
    </div>

    <!-- 仓库列表加载失败 -->
    <div v-if="repoFailed" class="state-block">
      <el-icon :size="36" class="state-icon">
        <WarningFilled />
      </el-icon>
      <p class="state-text">
        仓库列表加载失败，请稍后重试
      </p>
      <el-button type="primary" plain @click="loadRepos">
        重试
      </el-button>
    </div>

    <!-- 项目暂无仓库：提供 GitHub 授权入口 -->
    <el-empty
      v-else-if="!repoLoading && !repos.length"
      :description="canOperate ? '项目暂无关联仓库，连接 GitHub 授权后即可绑定' : '项目暂无关联仓库，请联系项目管理员授权'"
    >
      <el-button v-if="canOperate" type="primary" :loading="connecting" @click="connectGithub">
        连接 GitHub / 授权仓库
      </el-button>
      <el-button v-if="canOperate" @click="goBindRepo">
        去绑定仓库
      </el-button>
      <el-button v-if="!canOperate" @click="loadRepos">
        刷新
      </el-button>
    </el-empty>

    <!-- 列表加载失败 -->
    <div v-else-if="listFailed" class="state-block">
      <el-icon :size="36" class="state-icon">
        <WarningFilled />
      </el-icon>
      <p class="state-text">
        {{ view === "issues" ? "Issue" : "PR" }} 列表加载失败，请稍后重试
      </p>
      <el-button type="primary" plain @click="refreshList">
        重试
      </el-button>
    </div>

    <!-- 移动端：单列卡片列表 -->
    <MobileCardList
      v-else-if="isMobile"
      :items="mobileCardItems"
      :loading="listLoading"
      :total="total"
      :page="page"
      :page-size="PAGE_SIZE"
      :title-getter="mobileCardTitle"
      status-key="state"
      :status-map="mobileStatusMap"
      :fields="mobileCardFields"
      :actions="mobileCardActions"
      :empty-text="listEmptyText"
      @page-change="onPageChange"
      @retry="refreshList"
      @action="onCardAction"
    />

    <!-- 桌面端：表格列表（PR 追加 head_sha / 可合并） -->
    <template v-else>
      <el-table
        v-loading="listLoading"
        :data="items"
        row-key="number"
        size="small"
        border
        :empty-text="listEmptyText"
        @row-click="openDetail"
      >
        <el-table-column label="编号" width="80">
          <template #default="{ row }">
            #{{ row.number }}
          </template>
        </el-table-column>
        <el-table-column prop="title" label="标题" min-width="240" show-overflow-tooltip />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="STATE_META[row.state as RepoIssueState].type">
              {{ STATE_META[row.state as RepoIssueState].label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="标签" min-width="160">
          <template #default="{ row }">
            <template v-if="row.labels.length">
              <el-tag v-for="label in row.labels" :key="label" size="small" class="label-tag">
                {{ label }}
              </el-tag>
            </template>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="指派人" min-width="140">
          <template #default="{ row }">
            {{ joinList(row.assignees) }}
          </template>
        </el-table-column>
        <el-table-column label="更新时间" width="170">
          <template #default="{ row }">
            {{ formatDateTime(row.updated_at) }}
          </template>
        </el-table-column>
        <el-table-column v-if="view === 'pulls'" label="head_sha" width="120">
          <template #default="{ row }">
            {{ pullHeadSha(row) }}
          </template>
        </el-table-column>
        <el-table-column v-if="view === 'pulls'" label="可合并" width="90">
          <template #default="{ row }">
            <el-tag v-if="pullMergeable(row) !== null" size="small" :type="pullMergeable(row) ? 'success' : 'danger'">
              {{ pullMergeable(row) ? "是" : "否" }}
            </el-tag>
            <span v-else>-</span>
          </template>
        </el-table-column>
      </el-table>

      <el-pagination
        v-if="total > 0"
        class="pagination"
        layout="total, prev, pager, next"
        :total="total"
        :page-size="PAGE_SIZE"
        :current-page="page"
        @current-change="onPageChange"
      />
    </template>
  </div>

  <!-- 详情抽屉：正文 / 标签 / 指派人 / 状态 / PR checks / 关联 Agent -->
  <el-drawer
    v-model="detailVisible"
    :title="detailTitle"
    :size="isMobile ? '100%' : '560px'"
    destroy-on-close
    class="issue-pull-drawer"
  >
    <div v-loading="detailLoading" class="detail-body">
      <!-- 详情加载失败 -->
      <div v-if="detailFailed" class="state-block">
        <el-icon :size="36" class="state-icon">
          <WarningFilled />
        </el-icon>
        <p class="state-text">
          详情加载失败，请稍后重试
        </p>
        <el-button type="primary" plain @click="loadDetail">
          重试
        </el-button>
      </div>

      <template v-else-if="detail">
        <h3 class="detail-title">
          #{{ detail.number }} {{ detail.title }}
        </h3>

        <div class="detail-tags">
          <el-tag size="small" :type="STATE_META[detail.state].type">
            {{ STATE_META[detail.state].label }}
          </el-tag>
          <el-tag v-if="isPullDetail" size="small" :type="(detail as RepoPullDetailItem).mergeable ? 'success' : 'danger'">
            可合并：{{ (detail as RepoPullDetailItem).mergeable ? "是" : "否" }}
          </el-tag>
          <el-tag v-for="label in detail.labels" :key="label" size="small" type="info">
            {{ label }}
          </el-tag>
        </div>

        <el-descriptions :column="1" size="small" border class="detail-desc">
          <el-descriptions-item label="指派人">
            {{ joinList(detail.assignees) }}
          </el-descriptions-item>
          <el-descriptions-item label="更新时间">
            {{ formatDateTime(detail.updated_at) }}
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.created_at" label="创建时间">
            {{ formatDateTime(detail.created_at) }}
          </el-descriptions-item>
          <el-descriptions-item v-if="isPullDetail" label="head_sha">
            {{ (detail as RepoPullDetailItem).head_sha }}
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.html_url" label="GitHub">
            <el-link :href="detail.html_url" type="primary" target="_blank" rel="noopener noreferrer">
              查看页面
            </el-link>
          </el-descriptions-item>
        </el-descriptions>

        <!-- PR 检查项 -->
        <div v-if="isPullDetail" class="detail-section">
          <div class="detail-section-title">
            Checks
          </div>
          <div v-if="detailChecks.length" class="check-list">
            <div v-for="check in detailChecks" :key="check.name" class="check-item">
              <span class="check-name">{{ check.name }}</span>
              <el-tag size="small" :type="checkTagType(check.conclusion || check.status)">
                {{ check.conclusion || check.status }}
              </el-tag>
              <el-link v-if="check.url" :href="check.url" type="primary" target="_blank" rel="noopener noreferrer">
                详情
              </el-link>
            </div>
          </div>
          <span v-else class="muted-text">暂无检查项</span>
        </div>

        <!-- 关联 Agent 状态 -->
        <div class="detail-section">
          <div class="detail-section-title">
            关联 Agent
          </div>
          <div v-if="detail.agent" class="agent-row">
            <el-tag size="small">
              role：{{ detail.agent.role }}
            </el-tag>
            <el-tag size="small" type="warning">
              state：{{ detail.agent.state }}
            </el-tag>
          </div>
          <span v-else class="muted-text">暂无关联 Agent</span>
        </div>

        <!-- 正文（markdown 快照，html:false 已转义原始 HTML） -->
        <div class="detail-section">
          <div class="detail-section-title">
            正文
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div v-if="detail.body" class="markdown-body" v-html="renderBody(detail.body)" />
          <span v-else class="muted-text">暂无正文</span>
        </div>
      </template>
    </div>
  </el-drawer>
</template>

<style lang="scss" scoped>
.issues-pulls-tab {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
/* 工具栏：仓库下拉 + 视图切换 + 状态筛选 + 刷新；窄屏自动换行 */
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.repo-select {
  width: 280px;
  max-width: 100%;
}
.repo-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-lighter);
  border-radius: 6px;
}
.repo-name {
  font-weight: 600;
  color: var(--el-text-color-primary);
  overflow-wrap: anywhere;
}
.repo-meta-item {
  font-size: 12px;
}
/* 同步失败：展示后端 detail，避免只剩裸 502 */
.sync-error {
  margin-bottom: 0;
}
.refresh-btn {
  margin-left: auto;
}
/* 失败态：图标 + 文案 + 重试 */
.state-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 48px 16px;
  text-align: center;
}
.state-icon {
  color: var(--el-color-danger);
}
.state-text {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.label-tag {
  margin: 0 4px 2px 0;
}
.pagination {
  justify-content: flex-end;
}
/* 表格行可点击打开详情 */
.issues-pulls-tab :deep(.el-table__row) {
  cursor: pointer;
}
/* 详情抽屉 */
.detail-body {
  min-height: 160px;
}
.detail-title {
  margin: 0 0 12px;
  font-size: 16px;
  line-height: 1.5;
  word-break: break-word;
}
.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}
.detail-desc {
  margin-bottom: 16px;
}
.detail-section {
  margin-top: 16px;
}
.detail-section-title {
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 600;
}
.check-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.check-item {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 13px;
}
.check-name {
  flex: 1;
  min-width: 120px;
  word-break: break-all;
}
.agent-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.muted-text {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
/* 正文 markdown：保留换行、代码块与表格横向滚动 */
.markdown-body {
  font-size: 13px;
  line-height: 1.7;
  word-break: break-word;
  :deep(p) {
    margin: 0 0 8px;
    &:last-child {
      margin-bottom: 0;
    }
  }
  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4) {
    margin: 12px 0 8px;
    font-size: 14px;
    font-weight: 600;
    &:first-child {
      margin-top: 0;
    }
  }
  :deep(ul),
  :deep(ol) {
    margin: 4px 0 8px;
    padding-left: 20px;
  }
  :deep(code) {
    padding: 1px 4px;
    font-size: 12px;
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }
  :deep(pre) {
    max-width: 100%;
    margin: 8px 0;
    padding: 8px 10px;
    overflow-x: auto;
    background: var(--el-fill-color-light);
    border-radius: 6px;
    code {
      padding: 0;
      background: transparent;
      white-space: pre;
    }
  }
  :deep(blockquote) {
    margin: 8px 0;
    padding-left: 8px;
    color: var(--el-text-color-secondary);
    border-left: 3px solid var(--el-border-color);
  }
  :deep(table) {
    display: block;
    width: 100%;
    overflow-x: auto;
    font-size: 12px;
    border-collapse: collapse;
  }
  :deep(th),
  :deep(td) {
    padding: 4px 6px;
    border: 1px solid var(--el-border-color-lighter);
  }
}
/* 移动端：工具栏控件占满行宽，触摸目标 ≥44px */
@media (max-width: 991px) {
  .repo-select {
    width: 100%;
  }
  .view-switch,
  .state-switch {
    flex: 1 1 auto;
  }
  .refresh-btn {
    min-height: 44px;
    margin-left: 0;
  }
  :deep(.el-radio-button__inner) {
    min-height: 44px;
    line-height: 30px;
  }
}
</style>
