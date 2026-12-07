<script lang="ts" setup>
import type { ProjectRepoItem, ReleaseDetailItem, ReleaseItem, ReleaseStatus } from "@@/apis/platform/type"
import { createProjectReleaseApi, getPlatformReleaseApi, listProjectReleasesApi, listProjectReposApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"

/**
 * 项目发版历史页签（项目详情内嵌，独立组件）
 * - 入口：由项目详情页 #105 挂载，props 仅 projectId；本组件不改 detail.vue
 * - 列表：GET /v1/platform/projects/{project_id}/releases（limit/offset 分页，默认 20）
 * - 详情：行点击调 GET /v1/platform/releases/{release_id}，抽屉展示各仓库 tag/commit/status 与备注
 * - 新建：先取项目仓库（listProjectReposApi），勾选仓库并填写 commit（必填）+ 可选 note，
 *   二次确认后调 createProjectReleaseApi；成功关闭弹窗并刷新列表
 * - 错误：版本冲突 / 无仓库 / 无发版角色等由拦截器统一提示，页面保持可操作
 * - 桌面端表格 + 抽屉；移动端卡片列表 + 全屏抽屉，触摸目标 ≥44px
 */

const props = defineProps<{
  /** 当前项目 ID（发版列表与仓库均按该项目查询） */
  projectId: number
}>()

const router = useRouter()

const { isMobile } = useDevice()

/** 项目仓库（页面级预取，用于「无仓库禁用创建发版」） */
const repos = ref<ProjectRepoItem[]>([])

const repoLoaded = ref(false)

const repoLoading = ref(false)

/** 无仓库时禁用创建入口（仓库列表加载失败时不禁用，进弹窗后可重试） */
const noRepo = computed(() => repoLoaded.value && repos.value.length === 0)

/** 拉取项目仓库（静默失败，不阻断发版历史） */
async function loadProjectRepos() {
  repoLoading.value = true
  try {
    repos.value = await listProjectReposApi(props.projectId)
    repoLoaded.value = true
  } catch {
    // 拦截器已自动弹错；加载失败不改变禁用状态，弹窗内可重试
  } finally {
    repoLoading.value = false
  }
}

/** 跳转项目目录页编辑项目以绑定仓库（复用 ProjectDialog） */
function goBindRepo() {
  createVisible.value = false
  router.push({ path: "/projects", query: { editProject: String(props.projectId) } })
}

// #region 状态展示映射

/** 发版状态展示映射（与契约 status 枚举严格一致） */
const STATUS_META: Record<ReleaseStatus, { label: string, type: "info" | "warning" | "success" | "danger" }> = {
  requested: { label: "已受理", type: "info" },
  running: { label: "发版中", type: "warning" },
  success: { label: "成功", type: "success" },
  failed: { label: "失败", type: "danger" }
}

/** 模板内取状态展示信息（避免重复宽泛的类型断言） */
function statusMeta(status: ReleaseStatus) {
  return STATUS_META[status]
}

// #endregion

// #region 发版列表（limit/offset 分页）

/** 每页条数（默认 20） */
const PAGE_SIZE = 20

const loading = ref(false)

/** 非静默加载失败标记：展示失败态与重试入口 */
const failed = ref(false)

/** 当前页发版记录 */
const releases = ref<ReleaseItem[]>([])

/** 当前页码（1 起） */
const page = ref(1)

/** 后端未返回总数，以本页条数是否等于每页条数推断是否存在下一页 */
const hasNext = ref(false)

/** 拉取发版列表；silent 为 true 时静默刷新（失败保留旧数据） */
async function load(silent = false) {
  if (!props.projectId) return
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    const res = await listProjectReleasesApi(props.projectId, {
      limit: PAGE_SIZE,
      offset: (page.value - 1) * PAGE_SIZE
    })
    releases.value = res
    hasNext.value = res.length === PAGE_SIZE
    failed.value = false
  } catch {
    // 拦截器已自动弹错；非静默失败清空并展示重试，静默刷新保留旧数据
    if (!silent) {
      releases.value = []
      hasNext.value = false
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}

/** 上一页 */
function goPrevPage() {
  if (page.value <= 1) return
  page.value -= 1
  load()
}

/** 下一页（本页满页时才允许，避免请求空白页） */
function goNextPage() {
  if (!hasNext.value) return
  page.value += 1
  load()
}

// #endregion

// #region 发版详情抽屉

const detailVisible = ref(false)

const detailLoading = ref(false)

const detailFailed = ref(false)

/** 当前查看的发版 ID */
const detailReleaseId = ref<number | null>(null)

const detail = ref<ReleaseDetailItem | null>(null)

/** 打开详情抽屉并按 release_id 拉取完整信息（含备注） */
async function openDetail(release: ReleaseItem) {
  detailReleaseId.value = release.release_id
  detail.value = null
  detailFailed.value = false
  detailVisible.value = true
  await loadDetail()
}

/** 拉取发版详情；失败由拦截器提示，本组件提供重试 */
async function loadDetail() {
  if (detailReleaseId.value === null) return
  detailLoading.value = true
  detailFailed.value = false
  try {
    detail.value = await getPlatformReleaseApi(detailReleaseId.value)
  } catch {
    // 拦截器已自动弹错；保留失败态以便重试
    detailFailed.value = true
  } finally {
    detailLoading.value = false
  }
}

// 关闭抽屉即清空详情，避免下次打开闪现上一条数据
watch(detailVisible, (open) => {
  if (!open) {
    detail.value = null
    detailReleaseId.value = null
    detailFailed.value = false
  }
})

// #endregion

// #region 新建发版

/** 新建弹窗中的单个仓库表单项 */
interface RepoFormItem {
  /** 仓库信息（full_name / default_branch 用于展示） */
  repo: ProjectRepoItem
  /** 是否参与本次发版 */
  checked: boolean
  /** 该仓库的发版 commit（勾选后必填） */
  commit: string
}

const createVisible = ref(false)

/** 仓库列表加载中 */
const createLoading = ref(false)

/** 仓库列表加载失败 */
const createFailed = ref(false)

const repoForms = ref<RepoFormItem[]>([])

/** 发版说明（可选） */
const note = ref("")

const submitting = ref(false)

/** 已勾选的仓库 */
const selectedRepos = computed(() => repoForms.value.filter(item => item.checked))

/** 打开新建弹窗：重置表单并拉取最新仓库列表 */
function openCreate() {
  note.value = ""
  repoForms.value = []
  createFailed.value = false
  createVisible.value = true
  loadRepos()
}

/** 拉取项目仓库用于勾选；失败时弹窗内展示重试 */
async function loadRepos() {
  createLoading.value = true
  createFailed.value = false
  try {
    const repos = await listProjectReposApi(props.projectId)
    repoForms.value = repos.map(repo => ({ repo, checked: false, commit: "" }))
  } catch {
    // 拦截器已自动弹错；保留空列表与失败态，页面其余部分仍可操作
    repoForms.value = []
    createFailed.value = true
  } finally {
    createLoading.value = false
  }
}

/** 提交新建：本地校验仓库与 commit 后二次确认，再调创建接口 */
async function submitCreate() {
  const selected = selectedRepos.value
  if (!selected.length) {
    ElMessage.warning("请选择至少一个仓库")
    return
  }
  if (selected.some(item => !item.commit.trim())) {
    ElMessage.warning("请填写所选仓库的发版 commit")
    return
  }

  const repoText = selected.map(item => item.repo.full_name).join("、")
  try {
    await ElMessageBox.confirm(
      `确认对以下 ${selected.length} 个仓库发起发版：${repoText}？提交后进入发版队列。`,
      "确认发版",
      { type: "warning", confirmButtonText: "确认发版", cancelButtonText: "取消" }
    )
  } catch {
    // 用户取消二次确认，不做任何请求
    return
  }

  submitting.value = true
  try {
    const payload = {
      repos: selected.map(item => ({ repo_id: item.repo.repo_id, commit: item.commit.trim() })),
      note: note.value.trim() || undefined
    }
    const res = await createProjectReleaseApi(props.projectId, payload)
    ElMessage.success(`发版 ${res.version} 已受理`)
    createVisible.value = false
    page.value = 1
    await load()
  } catch {
    // 拦截器已提示版本冲突 / 无仓库 / 无发版角色等错误；保留弹窗与输入供调整
  } finally {
    submitting.value = false
  }
}

// #endregion

onMounted(() => {
  load()
  loadProjectRepos()
})

// 同一组件实例切换项目时重置分页与详情并重新加载
watch(() => props.projectId, () => {
  page.value = 1
  releases.value = []
  hasNext.value = false
  detailVisible.value = false
  createVisible.value = false
  repos.value = []
  repoLoaded.value = false
  load()
  loadProjectRepos()
})
</script>

<template>
  <div class="releases-tab">
    <div class="tab-header">
      <span class="tab-title">发版历史</span>
      <div class="tab-actions">
        <el-button size="small" :loading="loading" @click="load()">
          刷新
        </el-button>
        <el-button
          size="small"
          type="primary"
          :disabled="noRepo"
          :title="noRepo ? '该项目暂无仓库，请先绑定仓库' : ''"
          @click="openCreate"
        >
          新建发版
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="noRepo"
      type="warning"
      :closable="false"
      show-icon
      title="该项目暂无关联仓库，无法创建发版。"
      class="no-repo-alert"
    >
      <el-button size="small" type="primary" plain class="bind-repo-btn" @click="goBindRepo">
        去绑定仓库
      </el-button>
    </el-alert>

    <!-- 桌面端：表格 + 行点击详情 -->
    <template v-if="!isMobile">
      <el-table
        v-if="loading || releases.length"
        v-loading="loading"
        :data="releases"
        border
        @row-click="openDetail"
      >
        <el-table-column prop="version" label="版本" width="140" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="statusMeta((row as ReleaseItem).status).type">
              {{ statusMeta((row as ReleaseItem).status).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="创建时间" min-width="170">
          <template #default="{ row }">
            {{ formatDateTime((row as ReleaseItem).created_at) }}
          </template>
        </el-table-column>
        <el-table-column label="仓库 / tag" min-width="320">
          <template #default="{ row }">
            <div
              v-for="repo in (row as ReleaseItem).repos"
              :key="repo.repo_id"
              class="repo-line"
            >
              <span class="repo-name">#{{ repo.repo_id }}</span>
              <code class="repo-tag">{{ repo.tag || "-" }}</code>
              <el-tag size="small" :type="statusMeta(repo.status).type">
                {{ statusMeta(repo.status).label }}
              </el-tag>
            </div>
            <span v-if="!(row as ReleaseItem).repos.length" class="text-secondary">-</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click.stop="openDetail(row as ReleaseItem)">
              详情
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-empty v-else-if="failed" description="发版列表加载失败，请稍后重试">
        <el-button type="primary" @click="load()">
          重试
        </el-button>
      </el-empty>
      <el-empty v-else description="暂无发版记录" />

      <div v-if="releases.length" class="pager">
        <el-button size="small" :disabled="page <= 1" @click="goPrevPage">
          上一页
        </el-button>
        <span class="pager-text">第 {{ page }} 页</span>
        <el-button size="small" :disabled="!hasNext" @click="goNextPage">
          下一页
        </el-button>
      </div>
    </template>

    <!-- 移动端：单列卡片 -->
    <template v-else>
      <template v-if="loading">
        <div v-for="n in 2" :key="n" class="mobile-card">
          <el-skeleton :rows="4" animated />
        </div>
      </template>
      <el-empty v-else-if="failed" description="发版列表加载失败，请稍后重试" :image-size="90">
        <el-button type="primary" @click="load()">
          重试
        </el-button>
      </el-empty>
      <el-empty v-else-if="!releases.length" description="暂无发版记录" :image-size="90" />
      <template v-else>
        <div
          v-for="release in releases"
          :key="release.release_id"
          class="mobile-card mobile-card--clickable"
          @click="openDetail(release)"
        >
          <div class="mobile-card-head">
            <span class="mobile-card-title">{{ release.version }}</span>
            <el-tag size="small" :type="statusMeta(release.status).type">
              {{ statusMeta(release.status).label }}
            </el-tag>
          </div>
          <div class="mobile-card-sub">
            创建时间：{{ formatDateTime(release.created_at) }}
          </div>
          <div class="mobile-repos">
            <div v-for="repo in release.repos" :key="repo.repo_id" class="repo-line">
              <span class="repo-name">#{{ repo.repo_id }}</span>
              <code class="repo-tag">{{ repo.tag || "-" }}</code>
              <el-tag size="small" :type="statusMeta(repo.status).type">
                {{ statusMeta(repo.status).label }}
              </el-tag>
            </div>
            <span v-if="!release.repos.length" class="text-secondary">-</span>
          </div>
        </div>

        <div class="pager">
          <el-button class="pager-btn" :disabled="page <= 1" @click="goPrevPage">
            上一页
          </el-button>
          <span class="pager-text">第 {{ page }} 页</span>
          <el-button class="pager-btn" :disabled="!hasNext" @click="goNextPage">
            下一页
          </el-button>
        </div>
      </template>
    </template>

    <!-- 发版详情抽屉（含各仓库 tag/commit/status 与备注） -->
    <el-drawer
      v-model="detailVisible"
      :title="detail ? `发版详情 - ${detail.version}` : '发版详情'"
      :size="isMobile ? '100%' : '680px'"
    >
      <div v-loading="detailLoading" class="detail-body">
        <el-alert
          v-if="detailFailed && !detailLoading"
          type="error"
          :closable="false"
          class="detail-failed"
        >
          <template #title>
            发版详情加载失败
            <el-button link type="primary" @click="loadDetail">
              重试
            </el-button>
          </template>
        </el-alert>

        <template v-if="detail">
          <el-descriptions :column="1" border class="detail-desc">
            <el-descriptions-item label="版本">
              {{ detail.version }}
            </el-descriptions-item>
            <el-descriptions-item label="状态">
              <el-tag size="small" :type="statusMeta(detail.status).type">
                {{ statusMeta(detail.status).label }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="创建时间">
              {{ formatDateTime(detail.created_at) }}
            </el-descriptions-item>
            <el-descriptions-item label="备注">
              {{ detail.note || "—" }}
            </el-descriptions-item>
          </el-descriptions>

          <h3 class="detail-subtitle">
            仓库结果（{{ detail.repos.length }}）
          </h3>

          <el-table v-if="!isMobile && detail.repos.length" :data="detail.repos" border size="small">
            <el-table-column prop="repo_id" label="仓库 ID" width="100" />
            <el-table-column label="tag" min-width="120">
              <template #default="{ row }">
                <code class="repo-tag">{{ (row as { tag: string }).tag || "-" }}</code>
              </template>
            </el-table-column>
            <el-table-column label="commit" min-width="140">
              <template #default="{ row }">
                <code class="repo-tag">{{ (row as { commit: string }).commit }}</code>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="statusMeta((row as { status: ReleaseStatus }).status).type">
                  {{ statusMeta((row as { status: ReleaseStatus }).status).label }}
                </el-tag>
              </template>
            </el-table-column>
          </el-table>

          <div v-else-if="isMobile && detail.repos.length" class="mobile-repos">
            <div v-for="repo in detail.repos" :key="repo.repo_id" class="repo-card">
              <div class="repo-card-head">
                <span class="repo-name">仓库 #{{ repo.repo_id }}</span>
                <el-tag size="small" :type="statusMeta(repo.status).type">
                  {{ statusMeta(repo.status).label }}
                </el-tag>
              </div>
              <div class="repo-card-meta">
                <span>tag：<code class="repo-tag">{{ repo.tag || "-" }}</code></span>
                <span>commit：<code class="repo-tag">{{ repo.commit }}</code></span>
              </div>
            </div>
          </div>

          <el-empty v-else :image-size="80" description="发版下暂无仓库结果" />
        </template>
      </div>
    </el-drawer>

    <!-- 新建发版弹窗 -->
    <el-dialog
      v-model="createVisible"
      title="新建发版"
      :width="isMobile ? '100%' : '640px'"
      :fullscreen="isMobile"
      destroy-on-close
      class="release-create-dialog"
    >
      <div v-loading="createLoading" class="create-body">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="选择参与本次发版的仓库，并为每个仓库填写发版 commit。"
        />

        <el-alert
          v-if="createFailed && !createLoading"
          type="error"
          :closable="false"
          class="create-failed"
        >
          <template #title>
            仓库列表加载失败
            <el-button link type="primary" @click="loadRepos">
              重试
            </el-button>
          </template>
        </el-alert>

        <el-empty
          v-else-if="!createLoading && !repoForms.length"
          :image-size="80"
          description="该项目暂无仓库，无法创建发版"
        >
          <el-button type="primary" plain @click="goBindRepo">
            去绑定仓库
          </el-button>
        </el-empty>

        <div v-else class="repo-form-list">
          <div v-for="item in repoForms" :key="item.repo.repo_id" class="repo-form-item">
            <el-checkbox v-model="item.checked">
              {{ item.repo.full_name }}
            </el-checkbox>
            <div class="repo-form-meta">
              默认分支 {{ item.repo.default_branch }}
            </div>
            <el-input
              v-if="item.checked"
              v-model="item.commit"
              class="repo-commit-input"
              placeholder="必填：发版 commit（如 a1b2c3d）"
              maxlength="64"
              clearable
            />
          </div>
        </div>

        <el-form label-position="top" class="note-form">
          <el-form-item label="发版说明（可选）">
            <el-input
              v-model="note"
              type="textarea"
              :rows="3"
              maxlength="200"
              show-word-limit
              placeholder="填写本次发版说明"
            />
          </el-form-item>
        </el-form>
      </div>

      <template #footer>
        <div class="dialog-footer">
          <el-button @click="createVisible = false">
            取消
          </el-button>
          <el-button
            type="primary"
            :loading="submitting"
            :disabled="createLoading || !repoForms.length"
            @click="submitCreate"
          >
            创建发版
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.releases-tab {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.no-repo-alert {
  align-items: center;
}
.bind-repo-btn {
  margin-top: 8px;
}

.tab-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.tab-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.tab-actions {
  display: flex;
  gap: 8px;
}

.text-secondary {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.repo-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  line-height: 1.8;
}

.repo-line + .repo-line {
  margin-top: 2px;
}

.repo-name {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.repo-tag {
  padding: 0 4px;
  font-family: Consolas, Monaco, "Courier New", monospace;
  font-size: 12px;
  color: var(--el-text-color-primary);
  word-break: break-all;
  background: var(--el-fill-color-light);
  border-radius: 4px;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.pager-text {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

:deep(.el-table__row) {
  cursor: pointer;
}

// 详情抽屉
.detail-body {
  min-height: 160px;
}

.detail-failed {
  margin-bottom: 12px;
}

.detail-desc {
  margin-bottom: 20px;
}

.detail-subtitle {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.repo-card {
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
}

.repo-card + .repo-card {
  margin-top: 10px;
}

.repo-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.repo-card-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

// 新建发版弹窗
.create-body {
  min-height: 120px;
}

.create-failed {
  margin-top: 12px;
}

.repo-form-list {
  margin-top: 12px;
}

.repo-form-item {
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
}

.repo-form-item + .repo-form-item {
  margin-top: 10px;
}

.repo-form-meta {
  margin: 2px 0 0 24px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.repo-commit-input {
  margin-top: 8px;
}

.note-form {
  margin-top: 12px;
}

// 移动端（<992px）：标题与按钮纵向排列、按钮/输入框触摸目标 ≥44px
@media (max-width: 991px) {
  .tab-header {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .bind-repo-btn {
    width: 100%;
    min-height: 44px;
  }

  .tab-actions .el-button {
    flex: 1;
    min-height: 44px;
    margin: 0;
  }

  .mobile-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
  }

  .mobile-card--clickable {
    cursor: pointer;
  }

  .mobile-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .mobile-card-title {
    font-size: 16px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  .mobile-card-sub {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .mobile-repos {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .pager-btn {
    flex: 1;
    min-height: 44px;
    margin: 0;
  }

  .repo-form-item :deep(.el-checkbox) {
    min-height: 44px;
  }

  .repo-commit-input :deep(.el-input__wrapper) {
    min-height: 44px;
  }

  .dialog-footer {
    display: flex;
    gap: 8px;

    .el-button {
      flex: 1;
      min-height: 44px;
      margin: 0;
    }
  }
}
</style>
