<script lang="ts" setup>
import type {
  CreateGithubInstallationRequestData,
  GithubInstallationItem,
  GithubInstallationStatus,
  LlmBudgets,
  LlmModelItem,
  LlmProviderRequestData,
  LlmSettingsItem
} from "@@/apis/platform/type"
import type { FormInstance, FormRules, TagProps } from "element-plus"
import {
  createGithubInstallationApi,
  getLlmSettingsApi,
  listGithubInstallationsApi,
  updateLlmSettingsApi
} from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"

/**
 * 平台设置（系统设置区块，不新增路由）
 * - 入口：由系统设置页挂载（#107）
 * - GitHub App 安装：GET/POST /v1/platform/github/installations，列表 + 手动登记（installation_id/owner/repos）
 * - LLM 网关：GET/PUT /v1/platform/llm/settings，编辑 providers/models/budgets；
 *   api_key 只写不读（读取接口返回脱敏），输入框留空表示不修改，保存后不回显
 * - 权限：checkPermission(["admin", "settings"]) 为 false 时隐藏全部写操作，仅只读展示
 * - 失败态：区块加载失败展示重试；写失败保留表单，错误提示由拦截器统一负责
 * - 移动端（<992px，useDevice().isMobile）：列表转单列卡片，字段纵向堆叠，按钮触摸目标 ≥44px
 */
const { isMobile } = useDevice()

// 管理员（或具备 settings 权限）才可登记安装与修改 LLM 设置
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

// #region GitHub App 安装

const githubLoading = ref(false)

/** 非静默加载失败标记：展示失败态与重试 */
const githubFailed = ref(false)

/** 无权限标记：隐藏登记表单与列表操作 */
const githubForbidden = ref(false)

const installations = ref<GithubInstallationItem[]>([])

/** 手动登记表单（installation_id 以数字框维护，提交前校验为正整数） */
interface GithubFormState {
  installation_id: number | undefined
  owner: string
  repos: string[]
}

const githubFormRef = ref<FormInstance>()

const githubSubmitting = ref(false)

const githubForm = reactive<GithubFormState>({
  installation_id: undefined,
  owner: "",
  repos: []
})

const githubRules: FormRules = {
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
    githubLoading.value = true
    githubFailed.value = false
    githubForbidden.value = false
  }
  try {
    installations.value = await listGithubInstallationsApi()
    githubFailed.value = false
  } catch (error) {
    if (isForbidden(error)) {
      githubForbidden.value = true
      installations.value = []
      return
    }
    // 错误提示由拦截器统一负责，这里只维护失败态
    if (!silent) {
      installations.value = []
      githubFailed.value = true
    }
  } finally {
    githubLoading.value = false
  }
}

/** 登记 GitHub App 安装：成功后清空表单并刷新列表；失败保留表单便于修改重试 */
async function submitGithub() {
  const valid = await githubFormRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const installationId = Number(githubForm.installation_id)
  if (!Number.isInteger(installationId) || installationId <= 0) {
    ElMessage.warning("installation ID 必须是正整数")
    return
  }
  const owner = githubForm.owner.trim()
  if (!owner) {
    ElMessage.warning("请输入安装账户（owner）")
    return
  }
  githubSubmitting.value = true
  try {
    const data: CreateGithubInstallationRequestData = {
      installation_id: installationId,
      owner,
      repos: Array.from(new Set(githubForm.repos.flatMap(repo => repo.split(",")).map(repo => repo.trim()).filter(Boolean)))
    }
    await createGithubInstallationApi(data)
    ElMessage.success("GitHub App 安装记录已登记")
    resetGithubForm()
    await loadInstallations(true)
  } catch {
    // 失败（如重复登记 409）保留表单，错误提示由拦截器统一负责
  } finally {
    githubSubmitting.value = false
  }
}

/** 清空登记表单与校验状态 */
function resetGithubForm() {
  githubForm.installation_id = undefined
  githubForm.owner = ""
  githubForm.repos = []
  githubFormRef.value?.clearValidate()
}

// #endregion

// #region LLM 网关设置

/** 可编辑供应商（api_key 仅存在于组件内存，读取接口永不返回明文） */
interface LlmProviderForm {
  id: string
  name: string
  base_url: string
  api_key: string
  enabled: boolean
}

const llmLoading = ref(false)

const llmFailed = ref(false)

const llmForbidden = ref(false)

const llmSaving = ref(false)

const llmProviders = ref<LlmProviderForm[]>([])

const llmModels = ref<LlmModelItem[]>([])

/** 预算编辑行（budgets 为自由键值对象，这里按「键/值」逐行维护） */
interface BudgetRow {
  key: string
  value: string
}

const budgetRows = ref<BudgetRow[]>([])

/** 读取时的预算值类型，保存时用于还原 number/boolean，避免全部变成字符串 */
const budgetTypes: Record<string, "number" | "string" | "boolean"> = {}

/** 供应商 ID 候选：模型编辑时可直接选择已有供应商 */
const providerOptions = computed(() => llmProviders.value.map(item => item.id).filter(Boolean))

const llmEmpty = computed(() => !llmProviders.value.length && !llmModels.value.length && !budgetRows.value.length)

/** 把读取结果写入编辑态：清空 api_key 输入框，保证密钥不回显 */
function applyLlmSettings(data: LlmSettingsItem) {
  llmProviders.value = data.providers.map(item => ({
    id: item.id,
    name: item.name,
    base_url: item.base_url ?? "",
    api_key: "",
    enabled: item.enabled
  }))
  llmModels.value = data.models.map(item => ({ ...item }))
  budgetRows.value = Object.entries(data.budgets).map(([key, value]) => ({ key, value: String(value) }))
  Object.keys(budgetTypes).forEach(key => delete budgetTypes[key])
  Object.entries(data.budgets).forEach(([key, value]) => {
    budgetTypes[key] = typeof value === "boolean" ? "boolean" : typeof value === "number" ? "number" : "string"
  })
}

/** 拉取 LLM 设置；silent 用于保存后的静默刷新（失败保留当前编辑内容） */
async function loadLlm(silent = false) {
  if (!silent) {
    llmLoading.value = true
    llmFailed.value = false
    llmForbidden.value = false
  }
  try {
    const data = await getLlmSettingsApi()
    applyLlmSettings(data)
    llmFailed.value = false
  } catch (error) {
    if (isForbidden(error)) {
      llmForbidden.value = true
      applyLlmSettings({ providers: [], models: [], budgets: {} })
      return
    }
    // 错误提示由拦截器统一负责，这里只维护失败态
    if (!silent) {
      applyLlmSettings({ providers: [], models: [], budgets: {} })
      llmFailed.value = true
    }
  } finally {
    llmLoading.value = false
  }
}

/** 解析预算值：优先沿用读取时的类型；新增键按「true/false → boolean、纯数字 → number、其余 → string」推断 */
function parseBudgetValue(key: string, raw: string): number | string | boolean {
  const text = raw.trim()
  const originalType = budgetTypes[key]
  if (originalType === "boolean") {
    return text === "true"
  }
  if (originalType === "number") {
    const num = Number(text)
    return Number.isNaN(num) ? text : num
  }
  if (originalType === "string") {
    return text
  }
  if (text === "true" || text === "false") {
    return text === "true"
  }
  if (text !== "" && !Number.isNaN(Number(text))) {
    return Number(text)
  }
  return text
}

function addProvider() {
  llmProviders.value.push({ id: "", name: "", base_url: "", api_key: "", enabled: true })
}

function removeProvider(index: number) {
  llmProviders.value.splice(index, 1)
}

function addModel() {
  llmModels.value.push({ id: "", provider: providerOptions.value[0] ?? "", name: "" })
}

function removeModel(index: number) {
  llmModels.value.splice(index, 1)
}

function addBudget() {
  budgetRows.value.push({ key: "", value: "" })
}

function removeBudget(index: number) {
  budgetRows.value.splice(index, 1)
}

/** 保存 LLM 设置：api_key 为空则不提交该字段（表示不修改），保存成功后按返回结果回填 */
async function submitLlm() {
  const invalidProvider = llmProviders.value.find(item => !item.id.trim() || !item.name.trim())
  if (invalidProvider) {
    ElMessage.warning("供应商 ID 与展示名不能为空")
    return
  }
  const invalidModel = llmModels.value.find(item => !item.id.trim() || !item.provider.trim() || !item.name.trim())
  if (invalidModel) {
    ElMessage.warning("模型的 ID、所属供应商与名称不能为空")
    return
  }
  const providers: LlmProviderRequestData[] = llmProviders.value.map((item) => {
    const provider: LlmProviderRequestData = {
      id: item.id.trim(),
      name: item.name.trim(),
      base_url: item.base_url.trim(),
      enabled: item.enabled
    }
    // 仅提交用户本次输入的密钥；空值表示沿用服务端已保存的密钥
    const apiKey = item.api_key.trim()
    if (apiKey) {
      provider.api_key = apiKey
    }
    return provider
  })
  const models: LlmModelItem[] = llmModels.value.map(item => ({
    ...item,
    id: item.id.trim(),
    provider: item.provider.trim(),
    name: item.name.trim()
  }))
  const budgets: LlmBudgets = {}
  budgetRows.value.forEach((row) => {
    const key = row.key.trim()
    if (key) {
      budgets[key] = parseBudgetValue(key, row.value)
    }
  })
  llmSaving.value = true
  try {
    const data = await updateLlmSettingsApi({ providers, models, budgets })
    applyLlmSettings(data)
    ElMessage.success("LLM 设置已保存")
  } catch {
    // 错误提示由拦截器统一负责；保留当前编辑内容便于重试
  } finally {
    llmSaving.value = false
  }
}

// #endregion

/** 刷新两个区块（写操作后的手动刷新入口） */
function refreshAll() {
  loadInstallations()
  loadLlm()
}

onMounted(() => {
  loadInstallations()
  loadLlm()
})
</script>

<template>
  <el-card shadow="never" class="platform-settings">
    <template #header>
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-title">平台设置</span>
          <el-tag v-if="!canWrite" size="small" type="info">
            只读
          </el-tag>
        </div>
        <el-button size="small" :loading="githubLoading || llmLoading" @click="refreshAll">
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
        v-if="githubForbidden"
        type="info"
        :closable="false"
        show-icon
        title="当前账号没有平台管理权限，无法查看 GitHub App 安装信息"
      />

      <template v-else>
        <div v-loading="githubLoading" class="block-body">
          <el-empty v-if="githubFailed" description="安装记录加载失败，请稍后重试" :image-size="isMobile ? 90 : undefined">
            <el-button type="primary" @click="loadInstallations()">
              重试
            </el-button>
          </el-empty>
          <el-empty v-else-if="!installations.length && !githubLoading" description="暂无 GitHub App 安装记录" :image-size="isMobile ? 90 : undefined" />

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
          ref="githubFormRef"
          :model="githubForm"
          :rules="githubRules"
          label-position="top"
          class="github-form"
        >
          <div class="github-form-grid">
            <el-form-item label="Installation ID" prop="installation_id">
              <el-input-number
                v-model="githubForm.installation_id"
                :min="1"
                :precision="0"
                :controls="false"
                placeholder="纯数字 ID"
                class="form-control"
              />
            </el-form-item>
            <el-form-item label="Owner" prop="owner">
              <el-input v-model="githubForm.owner" placeholder="组织或用户名" />
            </el-form-item>
            <el-form-item label="仓库（repos）">
              <el-select
                v-model="githubForm.repos"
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
            <el-button type="primary" :loading="githubSubmitting" @click="submitGithub">
              登记安装
            </el-button>
            <el-button :disabled="githubSubmitting" @click="resetGithubForm">
              重置
            </el-button>
          </div>
        </el-form>
      </template>
    </section>

    <el-divider />

    <!-- LLM 网关设置 -->
    <section class="setting-block">
      <div class="block-head">
        <h4 class="block-title">
          LLM 网关设置
        </h4>
        <span class="block-tip">API Key 只写不读，输入框留空表示不修改已保存的密钥</span>
      </div>

      <el-alert
        v-if="llmForbidden"
        type="info"
        :closable="false"
        show-icon
        title="当前账号没有平台管理权限，无法查看 LLM 网关设置"
      />

      <div v-else v-loading="llmLoading" class="block-body">
        <el-empty v-if="llmFailed" description="LLM 设置加载失败，请稍后重试" :image-size="isMobile ? 90 : undefined">
          <el-button type="primary" @click="loadLlm()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else-if="llmEmpty && !llmLoading" description="暂无 LLM 配置" :image-size="isMobile ? 90 : undefined" />

        <template v-else>
          <!-- 供应商 -->
          <div class="sub-block">
            <div class="sub-head">
              <span class="sub-title">供应商</span>
              <el-button v-if="canWrite" size="small" @click="addProvider">
                新增供应商
              </el-button>
            </div>
            <el-empty v-if="!llmProviders.length" description="暂无供应商" :image-size="60" />
            <div v-else class="entity-list">
              <div v-for="(provider, index) in llmProviders" :key="index" class="entity-card">
                <div class="field">
                  <span class="field-label">供应商 ID</span>
                  <el-input v-if="canWrite" v-model="provider.id" placeholder="如 deepseek" />
                  <span v-else class="field-text">{{ provider.id || "—" }}</span>
                </div>
                <div class="field">
                  <span class="field-label">展示名</span>
                  <el-input v-if="canWrite" v-model="provider.name" placeholder="如 DeepSeek" />
                  <span v-else class="field-text">{{ provider.name || "—" }}</span>
                </div>
                <div class="field">
                  <span class="field-label">网关基址</span>
                  <el-input v-if="canWrite" v-model="provider.base_url" placeholder="https://..." />
                  <span v-else class="field-text break-all">{{ provider.base_url || "—" }}</span>
                </div>
                <div class="field">
                  <span class="field-label">API Key</span>
                  <el-input
                    v-if="canWrite"
                    v-model="provider.api_key"
                    type="password"
                    show-password
                    placeholder="留空表示不修改"
                  />
                  <span v-else class="field-text muted">已配置（不可回显）</span>
                </div>
                <div class="field field-inline">
                  <span class="field-label">启用</span>
                  <el-switch v-if="canWrite" v-model="provider.enabled" />
                  <el-tag v-else size="small" :type="provider.enabled ? 'success' : 'info'">
                    {{ provider.enabled ? "启用" : "停用" }}
                  </el-tag>
                </div>
                <div v-if="canWrite" class="entity-actions">
                  <el-button link type="danger" @click="removeProvider(index)">
                    删除供应商
                  </el-button>
                </div>
              </div>
            </div>
          </div>

          <!-- 模型 -->
          <div class="sub-block">
            <div class="sub-head">
              <span class="sub-title">模型</span>
              <el-button v-if="canWrite" size="small" @click="addModel">
                新增模型
              </el-button>
            </div>
            <el-empty v-if="!llmModels.length" description="暂无模型" :image-size="60" />
            <div v-else class="entity-list">
              <div v-for="(model, index) in llmModels" :key="index" class="entity-card model-card">
                <div class="field">
                  <span class="field-label">模型 ID</span>
                  <el-input v-if="canWrite" v-model="model.id" placeholder="如 gpt-4.1" />
                  <span v-else class="field-text">{{ model.id || "—" }}</span>
                </div>
                <div class="field">
                  <span class="field-label">所属供应商</span>
                  <el-select
                    v-if="canWrite"
                    v-model="model.provider"
                    filterable
                    allow-create
                    default-first-option
                    :reserve-keyword="false"
                    placeholder="选择或输入供应商 ID"
                    class="form-control"
                  >
                    <el-option v-for="providerId in providerOptions" :key="providerId" :label="providerId" :value="providerId" />
                  </el-select>
                  <span v-else class="field-text">{{ model.provider || "—" }}</span>
                </div>
                <div class="field">
                  <span class="field-label">模型名称</span>
                  <el-input v-if="canWrite" v-model="model.name" placeholder="如 GPT-4.1" />
                  <span v-else class="field-text">{{ model.name || "—" }}</span>
                </div>
                <div v-if="canWrite" class="entity-actions">
                  <el-button link type="danger" @click="removeModel(index)">
                    删除模型
                  </el-button>
                </div>
              </div>
            </div>
          </div>

          <!-- 预算 -->
          <div class="sub-block">
            <div class="sub-head">
              <span class="sub-title">预算</span>
              <el-button v-if="canWrite" size="small" @click="addBudget">
                新增预算项
              </el-button>
            </div>
            <el-empty v-if="!budgetRows.length" description="暂无预算配置" :image-size="60" />
            <div v-else class="entity-list">
              <div v-for="(row, index) in budgetRows" :key="index" class="budget-row">
                <el-input v-if="canWrite" v-model="row.key" placeholder="键，如 monthly_usd" class="budget-key" />
                <span v-else class="field-text budget-key">{{ row.key || "—" }}</span>
                <el-input v-if="canWrite" v-model="row.value" placeholder="值，如 100" class="budget-value" />
                <span v-else class="field-text budget-value">{{ row.value || "—" }}</span>
                <el-button v-if="canWrite" link type="danger" @click="removeBudget(index)">
                  删除
                </el-button>
              </div>
            </div>
          </div>

          <div v-if="canWrite" class="form-actions">
            <el-button type="primary" :loading="llmSaving" @click="submitLlm">
              保存 LLM 设置
            </el-button>
            <el-button :disabled="llmSaving" @click="loadLlm()">
              放弃修改
            </el-button>
          </div>
        </template>
      </div>
    </section>
  </el-card>
</template>

<style lang="scss" scoped>
.platform-settings {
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
  font-size: 15px;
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
.sub-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sub-block + .sub-block {
  margin-top: 16px;
}
.sub-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sub-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular);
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
.break-all {
  word-break: break-all;
}
.github-form {
  padding-top: 4px;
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
.entity-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.entity-card {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr)) minmax(0, 0.6fr);
  gap: 10px 16px;
  padding: 12px;
  background: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
}
.model-card {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.field-inline {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}
.field-label {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.field-text {
  font-size: 13px;
  color: var(--el-text-color-primary);
  overflow-wrap: anywhere;
}
.entity-actions {
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
}
.budget-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.budget-key {
  flex: 1;
  min-width: 0;
}
.budget-value {
  flex: 1;
  min-width: 0;
}

// 移动端（<992px）：表单与实体卡片单列堆叠、按钮全宽，触摸目标 ≥44px
@media (max-width: 991px) {
  .github-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .entity-card,
  .model-card {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .entity-actions {
    justify-content: flex-start;
  }
  .entity-actions .el-button {
    min-height: 44px;
  }
  .budget-row {
    flex-wrap: wrap;
  }
  .budget-key,
  .budget-value {
    flex: 1 1 100%;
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
