<script lang="ts" setup>
import type { GithubInstallationItem, GithubRepoItem, ProjectRepoItem } from "@@/apis/platform/type"
import {
  bindProjectRepoApi,
  getGithubInstallUrlApi,
  listGithubInstallationReposApi,
  listGithubInstallationsApi,
  listProjectReposApi
} from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"

/**
 * 项目详情 · GitHub 授权区块（#146）
 * - 数据：GET /v1/platform/github/installations（安装授权）+ GET /v1/platform/projects/{id}/repos（项目已绑定仓库）
 * - 授权入口：点击「连接 GitHub / 授权仓库」调 install-url（携带 project_id），成功后在当前窗口跳转 GitHub 安装页
 * - 绑定仓库：弹窗取 active installation 的授权仓库（GET installations/{id}/repos），多选后逐个 POST projects/{id}/repos；
 *   已绑定仓库置灰并标注「已绑定」，400 未授权 / 409 重复由拦截器提示且不写入
 * - 授权失效：项目仓库不在 active installation 授权列表，或不存在 active installation 时，展示失效横幅与重新授权入口
 * - 权限：checkPermission(["admin", "cd:manage"]) 为 false 时只读，不展示授权与绑定操作
 * - 安全：只展示 installation 元数据与仓库信息，不展示 token / 私钥
 * - 移动端（isMobile）：仓库列表转单列卡片，按钮触摸目标 ≥44px
 */
const props = defineProps<{
  /** 当前项目 ID（用于 install-url 与项目仓库接口） */
  projectId: number
}>()

const { isMobile } = useDevice()

/** 是否有权管理 GitHub 授权（无权限仅只读展示） */
const canOperate = computed(() => checkPermission(["admin", "cd:manage"]))

// #region 授权与项目仓库

const loading = ref(false)

/** 首次加载完成标记：刷新时不再整块骨架屏 */
const loaded = ref(false)

/** 非静默加载失败：展示失败态与重试入口 */
const failed = ref(false)

/** GitHub App 安装授权列表 */
const installations = ref<GithubInstallationItem[]>([])

/** 项目已绑定仓库 */
const projectRepos = ref<ProjectRepoItem[]>([])

/** active 安装（仅它们参与授权范围判断） */
const activeInstallations = computed(() => installations.value.filter(item => item.status === "active"))

/** 授权仓库集合（多个 active installation 取并集） */
const authorizedFullNames = computed(() => new Set(activeInstallations.value.flatMap(item => item.repos)))

/** 是否存在「repos 为空表示全部仓库」的安装（契约：POST installations repos 为空表示全部） */
const hasFullAccess = computed(() => activeInstallations.value.some(item => item.repos.length === 0))

/** 已绑定但不在授权范围内的仓库 */
const unauthorizedRepos = computed(() => {
  if (hasFullAccess.value) {
    return []
  }
  return projectRepos.value.filter(repo => !authorizedFullNames.value.has(repo.full_name))
})

/** 授权是否失效：有已绑定仓库，但没有 active installation，或部分仓库不在授权范围 */
const authInvalid = computed(() => projectRepos.value.length > 0
  && (activeInstallations.value.length === 0 || unauthorizedRepos.value.length > 0))

/** 失效横幅描述 */
const invalidDescription = computed(() => {
  if (!activeInstallations.value.length) {
    return "未找到有效的 GitHub App 安装授权，重新授权后才能继续同步 Issue/PR 与使用仓库能力。"
  }
  const names = unauthorizedRepos.value.map(repo => repo.full_name).join("、")
  return `以下仓库不在当前授权范围内：${names}。请重新授权并勾选这些仓库。`
})

/** 授权账号展示文案 */
const ownerText = computed(() => activeInstallations.value.map(item => item.owner).join("、"))

/** 单个仓库是否不在 active 授权范围（列表状态标记） */
function isRepoUnauthorized(repo: ProjectRepoItem) {
  return !hasFullAccess.value && !authorizedFullNames.value.has(repo.full_name)
}

/**
 * 拉取安装授权与项目仓库
 * @param silent 静默刷新：失败保留旧数据（绑定成功后的回填）
 */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    const [nextInstallations, nextRepos] = await Promise.all([
      listGithubInstallationsApi(),
      listProjectReposApi(props.projectId)
    ])
    installations.value = nextInstallations
    projectRepos.value = nextRepos
    failed.value = false
  } catch {
    // 拦截器已自动弹错；非静默失败展示重试，静默刷新保留旧数据
    if (!silent) {
      installations.value = []
      projectRepos.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
    if (!silent) {
      loaded.value = true
    }
  }
}

// #endregion

// #region 连接 GitHub

const connecting = ref(false)

/** 调 install-url 后在当前窗口跳转 GitHub App 安装页 */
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

// #endregion

// #region 选择授权仓库

const pickerVisible = ref(false)

const pickerLoading = ref(false)

/** 授权仓库加载失败（弹窗内展示重试） */
const pickerFailed = ref(false)

/** 当前选中的 installation（多个 active 安装时需用户先选择） */
const pickerInstallationId = ref<number | null>(null)

/** 当前 installation 的授权仓库 */
const pickerRepos = ref<GithubRepoItem[]>([])

/** 勾选的仓库 full_name */
const selectedNames = ref<string[]>([])

const submitting = ref(false)

/** 部分绑定失败的说明（400 未授权 / 409 重复，拦截器已提示，这里保留可读结果） */
const bindError = ref("")

/** 已绑定仓库 full_name 集合（用于置灰与「已绑定」标注） */
const boundNames = computed(() => new Set(projectRepos.value.map(repo => repo.full_name)))

/** 打开弹窗：默认选中唯一 active installation，多个时由用户选择 */
function openPicker() {
  if (!activeInstallations.value.length) {
    ElMessage.warning("请先连接 GitHub 并授权仓库")
    return
  }
  pickerVisible.value = true
  pickerInstallationId.value = activeInstallations.value.length === 1 ? activeInstallations.value[0].installation_id : null
  selectedNames.value = []
  bindError.value = ""
  pickerRepos.value = []
  pickerFailed.value = false
  if (pickerInstallationId.value !== null) {
    loadPickerRepos(pickerInstallationId.value)
  }
}

/** 拉取指定 installation 的授权仓库 */
async function loadPickerRepos(installationId: number) {
  pickerLoading.value = true
  pickerFailed.value = false
  try {
    const result = await listGithubInstallationReposApi(installationId)
    pickerRepos.value = result.repos
  } catch {
    // 拦截器已自动弹错；弹窗内展示失败态与重试
    pickerRepos.value = []
    pickerFailed.value = true
  } finally {
    pickerLoading.value = false
  }
}

/** 切换 installation：重拉授权仓库并清空已选 */
function onInstallationChange(value: number | null) {
  selectedNames.value = []
  bindError.value = ""
  pickerRepos.value = []
  pickerFailed.value = false
  if (value !== null) {
    loadPickerRepos(value)
  }
}

/** 重新拉取当前 installation 的授权仓库 */
function retryPickerRepos() {
  if (pickerInstallationId.value !== null) {
    loadPickerRepos(pickerInstallationId.value)
  }
}

/** 是否已绑定（模板置灰与标注） */
function isBound(repo: GithubRepoItem) {
  return boundNames.value.has(repo.full_name)
}

/** 逐个绑定勾选仓库；成功后刷新项目仓库与弹窗，失败项保留说明 */
async function submitBind() {
  if (submitting.value) {
    return
  }
  const selected = pickerRepos.value.filter(repo => selectedNames.value.includes(repo.full_name) && !boundNames.value.has(repo.full_name))
  if (!selected.length) {
    ElMessage.warning("请选择要绑定的仓库")
    return
  }
  submitting.value = true
  bindError.value = ""
  let success = 0
  const failures: string[] = []
  for (const repo of selected) {
    try {
      await bindProjectRepoApi(props.projectId, {
        full_name: repo.full_name,
        default_branch: repo.default_branch,
        private: repo.private,
        clone_url: repo.clone_url
      })
      success++
    } catch (error) {
      // 拦截器已提示（400 未授权 / 409 重复）；记录失败原因，不写入项目
      const detail = errorDetail(error)
      failures.push(detail ? `${repo.full_name}：${detail}` : repo.full_name)
    }
  }
  // 无论部分成功或全部失败，都刷新项目仓库，避免界面与实际数据不一致
  await load(true)
  if (success > 0) {
    ElMessage.success(`已绑定 ${success} 个仓库`)
    selectedNames.value = []
  }
  if (failures.length) {
    bindError.value = failures.join("；")
  } else {
    pickerVisible.value = false
  }
  // 刷新弹窗列表：已绑定项置灰，保留未绑定项供继续选择
  if (pickerInstallationId.value !== null) {
    await loadPickerRepos(pickerInstallationId.value)
  }
  submitting.value = false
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

// #endregion

watch(() => props.projectId, () => {
  loaded.value = false
  pickerVisible.value = false
  pickerRepos.value = []
  selectedNames.value = []
  load()
})

onMounted(() => load())
</script>

<template>
  <section class="github-auth-card">
    <div class="section-header">
      <span class="section-title">GitHub 授权</span>
      <el-button size="small" :loading="loading" @click="load()">
        刷新
      </el-button>
    </div>

    <!-- 首次加载骨架 -->
    <el-skeleton v-if="loading && !loaded" :rows="3" animated />

    <!-- 加载失败 -->
    <el-empty v-else-if="failed" description="GitHub 授权信息加载失败，请稍后重试" :image-size="90">
      <el-button type="primary" @click="load()">
        重试
      </el-button>
    </el-empty>

    <template v-else>
      <!-- 授权失效横幅 -->
      <el-alert
        v-if="authInvalid"
        class="auth-alert"
        type="error"
        :closable="false"
        show-icon
        title="GitHub 授权已失效，请重新授权"
        :description="invalidDescription"
      />

      <!-- 无管理权限提示 -->
      <el-alert
        v-if="!canOperate && !authInvalid"
        class="auth-alert"
        type="info"
        :closable="false"
        show-icon
        title="无权限管理 GitHub 授权，仅可查看已绑定仓库"
      />

      <!-- 空态：无仓库或未授权 -->
      <el-empty
        v-if="!projectRepos.length"
        :description="activeInstallations.length ? '尚未为项目绑定 GitHub 仓库' : '尚未连接 GitHub，授权并绑定仓库后可使用 Issue/PR 同步与 Agent 能力'"
        :image-size="90"
      >
        <el-button v-if="canOperate" type="primary" :loading="connecting" @click="connectGithub">
          连接 GitHub / 授权仓库
        </el-button>
        <el-button v-if="canOperate && activeInstallations.length" @click="openPicker">
          选择授权仓库
        </el-button>
      </el-empty>

      <template v-else>
        <!-- 操作按钮：重新授权 / 选择授权仓库 -->
        <div v-if="canOperate" class="auth-actions">
          <el-button type="primary" :loading="connecting" @click="connectGithub">
            {{ authInvalid ? "重新授权" : "连接 GitHub / 授权仓库" }}
          </el-button>
          <el-button :disabled="!activeInstallations.length" @click="openPicker">
            选择授权仓库
          </el-button>
        </div>

        <p v-if="ownerText" class="owner-hint">
          授权账号：{{ ownerText }}
        </p>

        <!-- 桌面端：仓库表格 -->
        <el-table v-if="!isMobile" :data="projectRepos" border size="small">
          <el-table-column prop="full_name" label="仓库" min-width="240" show-overflow-tooltip />
          <el-table-column label="默认分支" width="140">
            <template #default="{ row }">
              {{ row.default_branch || "—" }}
            </template>
          </el-table-column>
          <el-table-column label="类型" width="110">
            <template #default="{ row }">
              <el-tag size="small" :type="row.private ? 'warning' : 'success'" effect="plain">
                {{ row.private ? "私有" : "公开" }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="授权状态" width="120">
            <template #default="{ row }">
              <el-tag size="small" :type="isRepoUnauthorized(row as ProjectRepoItem) ? 'danger' : 'success'">
                {{ isRepoUnauthorized(row as ProjectRepoItem) ? "授权失效" : "正常" }}
              </el-tag>
            </template>
          </el-table-column>
        </el-table>

        <!-- 移动端：单列卡片 -->
        <template v-else>
          <div v-for="repo in projectRepos" :key="repo.repo_id" class="mobile-card">
            <div class="mobile-card-head">
              <span class="mobile-card-title">{{ repo.full_name }}</span>
              <el-tag size="small" :type="repo.private ? 'warning' : 'success'" effect="plain">
                {{ repo.private ? "私有" : "公开" }}
              </el-tag>
            </div>
            <div class="mobile-card-meta">
              <span>默认分支：{{ repo.default_branch || "—" }}</span>
              <el-tag size="small" :type="isRepoUnauthorized(repo) ? 'danger' : 'success'">
                {{ isRepoUnauthorized(repo) ? "授权失效" : "授权正常" }}
              </el-tag>
            </div>
          </div>
        </template>
      </template>
    </template>

    <!-- 选择授权仓库弹窗 -->
    <el-dialog
      v-model="pickerVisible"
      title="选择授权仓库"
      :width="isMobile ? '94%' : '620px'"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <div v-loading="pickerLoading" class="picker-body">
        <!-- 多个安装时先选择授权账号 -->
        <el-select
          v-if="activeInstallations.length > 1"
          v-model="pickerInstallationId"
          class="installation-select"
          placeholder="选择 GitHub 授权账号"
          @change="onInstallationChange"
        >
          <el-option
            v-for="item in activeInstallations"
            :key="item.installation_id"
            :label="`${item.owner}（installation ${item.installation_id}）`"
            :value="item.installation_id"
          />
        </el-select>

        <p v-else-if="activeInstallations.length" class="picker-hint">
          授权账号：{{ activeInstallations[0].owner }}
        </p>

        <!-- 授权仓库加载失败 -->
        <div v-if="pickerFailed" class="state-block">
          <p class="state-text">
            授权仓库加载失败，请稍后重试
          </p>
          <el-button type="primary" plain @click="retryPickerRepos">
            重试
          </el-button>
        </div>

        <el-empty
          v-else-if="!pickerLoading && !pickerRepos.length"
          :description="pickerInstallationId === null ? '请先选择 GitHub 授权账号' : '该授权下暂无可绑定的仓库'"
          :image-size="80"
        />

        <el-checkbox-group v-else-if="pickerInstallationId !== null" v-model="selectedNames" class="repo-options">
          <el-checkbox
            v-for="repo in pickerRepos"
            :key="repo.full_name"
            :value="repo.full_name"
            :disabled="isBound(repo)"
            class="repo-option"
          >
            <span class="option-name">{{ repo.full_name }}</span>
            <span class="option-meta">默认分支 {{ repo.default_branch || "—" }}</span>
            <el-tag size="small" :type="repo.private ? 'warning' : 'success'" effect="plain">
              {{ repo.private ? "私有" : "公开" }}
            </el-tag>
            <el-tag v-if="isBound(repo)" size="small" type="info">
              已绑定
            </el-tag>
          </el-checkbox>
        </el-checkbox-group>

        <el-alert
          v-if="bindError"
          class="bind-error"
          type="error"
          :closable="false"
          show-icon
          title="部分仓库绑定失败"
          :description="bindError"
        />
      </div>

      <template #footer>
        <el-button :disabled="submitting" @click="pickerVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" :disabled="!selectedNames.length" @click="submitBind">
          确认绑定
        </el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style lang="scss" scoped>
.github-auth-card {
  min-width: 0;
}
.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.section-title {
  font-size: 15px;
  font-weight: 600;
}
.auth-alert {
  margin-bottom: 12px;
}
.auth-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}
.owner-hint {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.picker-body {
  min-height: 120px;
}
.installation-select {
  width: 100%;
  margin-bottom: 12px;
}
.picker-hint {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.repo-options {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 46vh;
  overflow-y: auto;
}
.repo-option {
  display: flex;
  align-items: center;
  min-height: 40px;
  padding: 4px 8px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
.repo-option :deep(.el-checkbox__label) {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  min-width: 0;
}
.option-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.option-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.bind-error {
  margin-top: 12px;
}
.state-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 32px 16px;
  text-align: center;
}
.state-text {
  margin: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}
.mobile-card {
  padding: 12px;
  margin-bottom: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
}
.mobile-card:last-child {
  margin-bottom: 0;
}
.mobile-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.mobile-card-title {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.mobile-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: center;
  margin-top: 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

@media (max-width: 991px) {
  .section-header {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .section-header .el-button {
    width: 100%;
    min-height: 44px;
  }
  .auth-actions {
    flex-direction: column;
  }
  .auth-actions .el-button {
    width: 100%;
    min-height: 44px;
    margin-left: 0;
  }
  .repo-option {
    min-height: 44px;
  }
}
</style>
