<script lang="ts" setup>
import type {
  CreateGithubInstallationRequestData,
  GithubInstallationItem,
  GithubInstallationStatus
} from "@@/apis/platform/type"
import type { FormInstance, FormRules, TagProps } from "element-plus"
import { createGithubInstallationApi, listGithubInstallationsApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"

/**
 * 系统设置 - 平台设置
 * - 入口：/settings/platform（由 #126 在路由中登记为本页，本文件不改路由）
 * - 内容：从 PlatformSettings.vue 拆出的 GitHub App 安装管理
 *   GET /v1/platform/github/installations 列表（installation_id/owner/repos/status）
 *   POST /v1/platform/github/installations 手动登记，成功后静默刷新列表
 * - 权限：checkPermission(["admin", "settings"]) 为 false 时只读，隐藏登记表单；
 *   接口 403 时只展示无权限说明，不弹重试
 * - 失败态：加载失败展示重试；写失败保留表单，错误提示由拦截器统一负责
 * - 移动端（<992px，useDevice().isMobile）：列表转单列卡片，表单单列堆叠，按钮触摸目标 ≥44px
 */
defineOptions({ name: "SettingsPlatform" })

const { isMobile } = useDevice()

// 管理员（或具备 settings 权限）才可登记 GitHub App 安装
const canWrite = computed(() => checkPermission(["admin", "settings"]))

/** 接口 403（非 platform:admin）时只展示无权限说明，不弹重试 */
function isForbidden(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status === 403
}

/** GitHub App 安装状态展示信息（契约仅称「状态」，枚举值按 GitHub App 语义） */
const INSTALLATION_STATUS_META: Record<GithubInstallationStatus, { text: string, type: TagProps["type"] }> = {
  active: { text: "启用", type: "success" },
  suspended: { text: "已暂停", type: "warning" },
  pending: { text: "待确认", type: "info" }
}

/** 状态文案与 tag 类型；未知状态直接展示原值 */
function statusMeta(status: GithubInstallationStatus): { text: string, type: TagProps["type"] } {
  return INSTALLATION_STATUS_META[status] ?? { text: status, type: "info" }
}

const loading = ref(false)

/** 非静默加载失败标记：展示失败态与重试 */
const failed = ref(false)

/** 无权限标记：隐藏登记表单与列表操作 */
const forbidden = ref(false)

const installations = ref<GithubInstallationItem[]>([])

/** 手动登记表单（installation_id 以数字框维护，提交前校验为正整数） */
interface GithubFormState {
  installation_id: number | undefined
  owner: string
  repos: string[]
}

const formRef = ref<FormInstance>()

const submitting = ref(false)

const form = reactive<GithubFormState>({
  installation_id: undefined,
  owner: "",
  repos: []
})

const rules: FormRules = {
  installation_id: [
    { required: true, message: "请输入 installation ID", trigger: "blur" }
  ],
  owner: [
    { required: true, message: "请输入安装账户（owner）", trigger: "blur" }
  ]
}

/** 仓库候选：已有安装记录里出现过的仓库，供多选；也可直接输入新仓库后回车添加 */
const repoOptions = computed(() => {
  const repos = new Set<string>()
  installations.value.forEach(item => item.repos.forEach(repo => repos.add(repo)))
  return Array.from(repos)
})

/** 拉取安装列表；silent 用于登记成功后的静默刷新（失败保留旧数据） */
async function loadInstallations(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
    forbidden.value = false
  }
  try {
    installations.value = await listGithubInstallationsApi()
    failed.value = false
  } catch (error) {
    if (isForbidden(error)) {
      forbidden.value = true
      installations.value = []
      return
    }
    // 错误提示由拦截器统一负责，这里只维护失败态
    if (!silent) {
      installations.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}

/** 登记 GitHub App 安装：成功后清空表单并刷新列表；失败保留表单便于修改重试 */
async function submitInstallation() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const installationId = Number(form.installation_id)
  if (!Number.isInteger(installationId) || installationId <= 0) {
    ElMessage.warning("installation ID 必须是正整数")
    return
  }
  const owner = form.owner.trim()
  if (!owner) {
    ElMessage.warning("请输入安装账户（owner）")
    return
  }
  submitting.value = true
  try {
    const data: CreateGithubInstallationRequestData = {
      installation_id: installationId,
      owner,
      repos: Array.from(new Set(form.repos.flatMap(repo => repo.split(",")).map(repo => repo.trim()).filter(Boolean)))
    }
    await createGithubInstallationApi(data)
    ElMessage.success("GitHub App 安装记录已登记")
    resetForm()
    await loadInstallations(true)
  } catch {
    // 失败（如重复登记 409）保留表单，错误提示由拦截器统一负责
  } finally {
    submitting.value = false
  }
}

/** 清空登记表单与校验状态 */
function resetForm() {
  form.installation_id = undefined
  form.owner = ""
  form.repos = []
  formRef.value?.clearValidate()
}

onMounted(() => {
  loadInstallations()
})
</script>

<template>
  <div class="app-container platform-page">
    <el-card shadow="never" class="platform-card">
      <template #header>
        <div class="card-header">
          <div class="card-title-group">
            <span class="card-title">平台设置</span>
            <el-tag v-if="!canWrite" size="small" type="info">
              只读
            </el-tag>
          </div>
          <el-button size="small" :loading="loading" :disabled="forbidden" @click="loadInstallations()">
            刷新
          </el-button>
        </div>
      </template>

      <!-- GitHub App 安装 -->
      <section class="setting-block">
        <div class="block-head">
          <h4 class="block-title">
            GitHub App 安装
          </h4>
          <span class="block-tip">登记已安装的 GitHub App，授权仓库可选已有仓库或直接输入</span>
        </div>

        <el-alert
          v-if="forbidden"
          type="info"
          :closable="false"
          show-icon
          title="当前账号没有平台管理权限，无法查看 GitHub App 安装信息"
        />

        <template v-else>
          <div v-loading="loading" class="block-body">
            <el-empty v-if="failed" description="安装记录加载失败，请稍后重试" :image-size="isMobile ? 90 : undefined">
              <el-button type="primary" @click="loadInstallations()">
                重试
              </el-button>
            </el-empty>
            <el-empty v-else-if="!installations.length && !loading" description="暂无 GitHub App 安装记录" :image-size="isMobile ? 90 : undefined" />

            <!-- 桌面端：表格 -->
            <el-table v-else-if="!isMobile" :data="installations" border>
              <el-table-column prop="installation_id" label="Installation ID" min-width="150" />
              <el-table-column prop="owner" label="Owner" min-width="140" show-overflow-tooltip />
              <el-table-column label="授权仓库" min-width="240">
                <template #default="{ row }">
                  <template v-if="row.repos.length">
                    <el-tag v-for="repo in row.repos" :key="repo" size="small" type="info" class="repo-tag">
                      {{ repo }}
                    </el-tag>
                  </template>
                  <span v-else class="muted">—</span>
                </template>
              </el-table-column>
              <el-table-column label="状态" width="110">
                <template #default="{ row }">
                  <el-tag size="small" :type="statusMeta(row.status).type">
                    {{ statusMeta(row.status).text }}
                  </el-tag>
                </template>
              </el-table-column>
            </el-table>

            <!-- 移动端：单列卡片 -->
            <div v-else class="mobile-list">
              <div v-for="item in installations" :key="item.installation_id" class="mobile-card">
                <div class="mobile-card-head">
                  <span class="mobile-card-title">#{{ item.installation_id }} · {{ item.owner }}</span>
                  <el-tag size="small" :type="statusMeta(item.status).type">
                    {{ statusMeta(item.status).text }}
                  </el-tag>
                </div>
                <div class="mobile-card-label">
                  授权仓库
                </div>
                <div class="repo-tags">
                  <el-tag v-for="repo in item.repos" :key="repo" size="small" type="info">
                    {{ repo }}
                  </el-tag>
                  <span v-if="!item.repos.length" class="muted">—</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 手动登记（仅管理员可见） -->
          <el-form
            v-if="canWrite"
            ref="formRef"
            :model="form"
            :rules="rules"
            label-position="top"
            class="github-form"
          >
            <div class="github-form-grid">
              <el-form-item label="Installation ID" prop="installation_id">
                <el-input-number
                  v-model="form.installation_id"
                  :min="1"
                  :precision="0"
                  :controls="false"
                  placeholder="纯数字 ID"
                  class="form-control"
                />
              </el-form-item>
              <el-form-item label="Owner" prop="owner">
                <el-input v-model="form.owner" placeholder="组织或用户名" />
              </el-form-item>
              <el-form-item label="仓库（repos）">
                <el-select
                  v-model="form.repos"
                  multiple
                  filterable
                  allow-create
                  default-first-option
                  :reserve-keyword="false"
                  placeholder="多选，或输入后回车；支持逗号分隔"
                  class="form-control"
                >
                  <el-option v-for="repo in repoOptions" :key="repo" :label="repo" :value="repo" />
                </el-select>
              </el-form-item>
            </div>
            <div class="form-actions">
              <el-button type="primary" :loading="submitting" @click="submitInstallation">
                登记安装
              </el-button>
              <el-button :disabled="submitting" @click="resetForm">
                重置
              </el-button>
            </div>
          </el-form>
        </template>
      </section>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.platform-card {
  margin-bottom: 16px;
}
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.card-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
}
.card-title {
  font-size: 16px;
  font-weight: 600;
}
.setting-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.block-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.block-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.block-tip {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.block-body {
  min-height: 80px;
}
.repo-tag {
  margin: 2px 4px 2px 0;
}
.repo-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.github-form {
  padding-top: 12px;
  border-top: 1px dashed var(--el-border-color-lighter);
}
.github-form-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 16px;
}
.form-control {
  width: 100%;
}
.form-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

// 移动端（<992px）：表单单列堆叠、按钮全宽，触摸目标 ≥44px
@media (max-width: 991px) {
  .platform-page {
    padding: 12px;
  }
  .platform-card {
    :deep(.el-card__body) {
      padding: 12px;
    }
  }
  .github-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .form-actions {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .form-actions .el-button {
    width: 100%;
    min-height: 44px;
    margin: 0;
  }
  .mobile-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .mobile-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
  }
  .mobile-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .mobile-card-title {
    font-size: 15px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
  }
  .mobile-card-label {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  :deep(.el-input__wrapper) {
    min-height: 44px;
  }
}
</style>
