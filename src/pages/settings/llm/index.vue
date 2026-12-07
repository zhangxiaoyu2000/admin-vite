<script lang="ts" setup>
import type { LlmBudgets, LlmModelItem, LlmProviderRequestData, LlmSettingsItem } from "@@/apis/platform/type"
import { getLlmSettingsApi, updateLlmSettingsApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"

/**
 * 系统设置 - LLM 网关设置（#123）
 * - 数据：GET/PUT /v1/platform/llm/settings，编辑 providers/models/budgets
 * - 密钥只写不读：读取接口不返回明文，输入框留空表示不修改已保存的密钥；只有用户输入时才提交 api_key
 * - 权限：checkPermission(["admin", "settings"]) 为 false 时隐藏全部写操作，仅只读展示
 * - 失败态：加载失败展示重试；保存失败保留编辑内容并展示内联提示（具体错误由拦截器统一弹出）
 * - 移动端（<992px，useDevice().isMobile）：实体卡片单列堆叠，表单控件与按钮触摸目标 ≥44px
 */
const { isMobile } = useDevice()

// 管理员（或具备 settings 权限）才可修改 LLM 设置
const canWrite = computed(() => checkPermission(["admin", "settings"]))

/** 接口 403（非 platform:admin）时只展示无权限说明，不弹重试 */
function isForbidden(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status === 403
}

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

/** 保存失败标记：页面只维护状态，异常文案由 axios 拦截器统一提示 */
const llmSaveFailed = ref(false)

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
    id: item.id || item.name,
    name: item.name,
    base_url: item.base_url ?? "",
    api_key: item.api_key ?? "",
    enabled: item.enabled ?? true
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
    llmSaveFailed.value = false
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
  llmSaveFailed.value = false
}

function removeProvider(index: number) {
  llmProviders.value.splice(index, 1)
}

function addModel() {
  llmModels.value.push({ id: "", provider: providerOptions.value[0] ?? "", name: "" })
  llmSaveFailed.value = false
}

function removeModel(index: number) {
  llmModels.value.splice(index, 1)
}

function addBudget() {
  budgetRows.value.push({ key: "", value: "" })
  llmSaveFailed.value = false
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
  llmSaveFailed.value = false
  try {
    const data = await updateLlmSettingsApi({ providers, models, budgets })
    applyLlmSettings(data)
    ElMessage.success("LLM 设置已保存")
  } catch {
    // 异常文案由拦截器统一提示；这里标记失败并保留编辑内容，便于修改后重试
    llmSaveFailed.value = true
  } finally {
    llmSaving.value = false
  }
}

// 首次进入页面自动拉取配置；刷新按钮复用同一个 loadLlm，挂载后不再重复请求
onMounted(loadLlm)
</script>

<template>
  <div class="app-container llm-settings-page">
    <el-card shadow="never" class="llm-settings-card">
      <template #header>
        <div class="card-header">
          <div class="card-title-group">
            <span class="card-title">LLM 网关设置</span>
            <el-tag v-if="!canWrite" size="small" type="info">
              只读
            </el-tag>
          </div>
          <el-button size="small" :loading="llmLoading" @click="loadLlm()">
            刷新
          </el-button>
        </div>
      </template>

      <div class="block-head">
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
        <el-empty v-else-if="llmEmpty && !llmLoading" description="暂无 LLM 配置" :image-size="isMobile ? 90 : undefined">
          <div v-if="canWrite" class="empty-actions">
            <el-button size="small" @click="addProvider">
              新增供应商
            </el-button>
            <el-button size="small" @click="addModel">
              新增模型
            </el-button>
            <el-button size="small" @click="addBudget">
              新增预算项
            </el-button>
          </div>
        </el-empty>

        <template v-else>
          <el-alert
            v-if="llmSaveFailed"
            type="error"
            show-icon
            title="LLM 设置保存失败，请检查后重试"
            class="save-alert"
            @close="llmSaveFailed = false"
          />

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
                    type="text"
                    placeholder="已配置密钥会显示首尾各 4 位，直接覆盖即可修改"
                    autocomplete="off"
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
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.llm-settings-page {
  margin-bottom: 16px;
}
.llm-settings-card {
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
.block-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
}
.block-tip {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.block-body {
  min-height: 80px;
}
.save-alert {
  margin-bottom: 12px;
}
.empty-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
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
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.break-all {
  word-break: break-all;
}
.form-control {
  width: 100%;
}
.form-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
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
  .llm-settings-page {
    padding: 12px;
  }
  .llm-settings-card {
    :deep(.el-card__body) {
      padding: 12px;
    }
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
  .empty-actions {
    flex-direction: column;
    align-items: stretch;
  }
  .empty-actions .el-button {
    min-height: 44px;
    margin: 0;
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
  :deep(.el-input__wrapper),
  :deep(.el-select__wrapper) {
    min-height: 44px;
  }
}
</style>
