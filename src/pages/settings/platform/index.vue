<script lang="ts" setup>
import type {
  GithubAppSettingsItem,
  GithubInstallationItem,
  GithubInstallationStatus,
  UpdateGithubAppSettingsRequestData
} from "@@/apis/platform/type"
import type { FormInstance, FormRules, TagProps } from "element-plus"
import { getGithubAppSettingsApi, listGithubInstallationsApi, updateGithubAppSettingsApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"
import { checkPermission } from "@@/utils/permission"

/**
 * 系统设置 - 平台设置
 * - 入口：/settings/platform（路由由 #126 登记，本文件不改路由）
 * - GitHub App 配置：GET/PUT /v1/platform/github/app-settings
 *   App ID / App slug 可写；私钥与 Webhook Secret 只写不读，留空表示不修改，保存后清空输入且不回显
 * - GitHub App 安装：GET /v1/platform/github/installations 只读列表（安装记录由 GitHub 回调写入，不再手工登记）
 * - 权限：checkPermission(["admin", "settings"]) 为 false 时只读（不显示密钥输入与保存）；
 *   接口 403（非 platform:admin）时只展示无权限说明，不弹重试
 * - 失败态：各区块加载失败可单独重试；保存失败保留输入，错误提示由拦截器统一负责
 * - 移动端（<992px，useDevice().isMobile）：单列卡片、表单单列堆叠，按钮触摸目标 ≥44px
 */
defineOptions({ name: "SettingsPlatform" })

const { isMobile } = useDevice()

// 管理员（或具备 settings 权限）才可编辑 GitHub App 配置
const canWrite = computed(() => checkPermission(["admin", "settings"]))

/** 接口 403（非 platform:admin）时只展示无权限说明，不弹重试 */
function isForbidden(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status === 403
}

/** GitHub App 安装状态展示信息（契约状态含 active/suspended/deleted，旧值 pending 一并保留） */
const INSTALLATION_STATUS_META: Record<string, { text: string, type: TagProps["type"] }> = {
  active: { text: "启用", type: "success" },
  suspended: { text: "已暂停", type: "warning" },
  deleted: { text: "已删除", type: "danger" },
  pending: { text: "待确认", type: "info" }
}

/** 状态文案与 tag 类型；未知状态直接展示原值 */
function statusMeta(status: GithubInstallationStatus): { text: string, type: TagProps["type"] } {
  return INSTALLATION_STATUS_META[status] ?? { text: status, type: "info" }
}

/** 页面级无权限标记：任一接口 403 即整页只显示提示 */
const pageForbidden = ref(false)

/** 私钥输入框是否临时显示明文（默认密码态） */
const privateKeyVisible = ref(false)

// #region GitHub App 配置

const settingsLoading = ref(false)

/** 非静默加载失败标记：展示失败态与重试 */
const settingsFailed = ref(false)

const settingsSaving = ref(false)

/** 服务端已保存的配置（私钥/Secret 只有是否已配置的标记） */
const appSettings = ref<GithubAppSettingsItem | null>(null)

/** 可编辑表单（密钥仅存在于组件内存，保存成功后立即清空） */
interface GithubAppFormState {
  app_id: number | undefined
  app_slug: string
  private_key: string
  webhook_secret: string
}

const settingsFormRef = ref<FormInstance>()

const appForm = reactive<GithubAppFormState>({
  app_id: undefined,
  app_slug: "",
  private_key: "",
  webhook_secret: ""
})

const appRules: FormRules = {
  app_id: [
    { required: true, message: "请输入 App ID", trigger: "blur" },
    { type: "integer", min: 1, message: "App ID 必须是正整数", trigger: "blur" }
  ],
  app_slug: [
    { required: true, message: "请输入 App slug", trigger: "blur" },
    { pattern: /^[a-z0-9-]+$/i, message: "App slug 只能包含字母、数字和连字符", trigger: "blur" }
  ]
}

/** 把读取结果写入表单：密钥输入框始终清空，保证私钥/Secret 不回显 */
function applyAppSettings(data: GithubAppSettingsItem) {
  appSettings.value = data
  appForm.app_id = data.app_id ?? undefined
  appForm.app_slug = data.app_slug ?? ""
  appForm.private_key = ""
  appForm.webhook_secret = ""
  privateKeyVisible.value = false
  settingsFormRef.value?.clearValidate()
}

/** 拉取 GitHub App 配置；silent 用于保存后的静默刷新（失败保留当前输入） */
async function loadAppSettings(silent = false) {
  if (!silent) {
    settingsLoading.value = true
    settingsFailed.value = false
    pageForbidden.value = false
  }
  try {
    const data = await getGithubAppSettingsApi()
    applyAppSettings(data)
    settingsFailed.value = false
  } catch (error) {
    if (isForbidden(error)) {
      pageForbidden.value = true
      appSettings.value = null
      return
    }
    // 错误提示由拦截器统一负责，这里只维护失败态
    if (!silent) {
      appSettings.value = null
      settingsFailed.value = true
    }
  } finally {
    settingsLoading.value = false
  }
}

/** 恢复为服务端最近一次配置（同时清空密钥输入） */
function resetAppForm() {
  if (appSettings.value) {
    applyAppSettings(appSettings.value)
    return
  }
  appForm.app_id = undefined
  appForm.app_slug = ""
  appForm.private_key = ""
  appForm.webhook_secret = ""
  privateKeyVisible.value = false
  settingsFormRef.value?.clearValidate()
}

/** 保存 GitHub App 配置：密钥留空则不提交（不覆盖已保存值），成功后按返回结果清空输入 */
async function submitAppSettings() {
  if (!canWrite.value) {
    return
  }
  const valid = await settingsFormRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const appId = Number(appForm.app_id)
  if (!Number.isInteger(appId) || appId <= 0) {
    ElMessage.warning("App ID 必须是正整数")
    return
  }
  const appSlug = appForm.app_slug.trim()
  if (!appSlug) {
    ElMessage.warning("请输入 App slug")
    return
  }
  const data: UpdateGithubAppSettingsRequestData = {
    app_id: appId,
    app_slug: appSlug
  }
  // 仅提交本次输入；空值表示沿用服务端已保存的私钥/Secret
  const privateKey = appForm.private_key.trim()
  if (privateKey) {
    data.private_key = privateKey
  }
  if (appForm.webhook_secret.trim()) {
    data.webhook_secret = appForm.webhook_secret
  }
  settingsSaving.value = true
  try {
    const result = await updateGithubAppSettingsApi(data)
    applyAppSettings(result)
    ElMessage.success("GitHub App 配置已保存")
  } catch {
    // 失败时保留输入便于修改重试，错误提示由拦截器统一负责
  } finally {
    settingsSaving.value = false
  }
}

// #endregion

// #region GitHub App 安装

const installationsLoading = ref(false)

/** 非静默加载失败标记：展示失败态与重试 */
const installationsFailed = ref(false)

const installations = ref<GithubInstallationItem[]>([])

/** 拉取安装列表（只读）；失败时保留 retry 入口 */
async function loadInstallations(silent = false) {
  if (!silent) {
    installationsLoading.value = true
    installationsFailed.value = false
    pageForbidden.value = false
  }
  try {
    installations.value = await listGithubInstallationsApi()
    installationsFailed.value = false
  } catch (error) {
    if (isForbidden(error)) {
      pageForbidden.value = true
      installations.value = []
      return
    }
    // 错误提示由拦截器统一负责，这里只维护失败态
    if (!silent) {
      installations.value = []
      installationsFailed.value = true
    }
  } finally {
    installationsLoading.value = false
  }
}

// #endregion

/** 顶部刷新：并行加载配置与安装记录 */
const pageLoading = computed(() => settingsLoading.value || installationsLoading.value)

async function loadAll() {
  await Promise.all([loadAppSettings(), loadInstallations()])
}

onMounted(loadAll)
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
          <el-button size="small" :loading="pageLoading" :disabled="pageForbidden" @click="loadAll()">
            刷新
          </el-button>
        </div>
      </template>

      <el-alert
        v-if="pageForbidden"
        type="info"
        :closable="false"
        show-icon
        title="当前账号没有平台管理权限，无法查看平台设置"
      />

      <template v-else>
        <!-- GitHub App 配置 -->
        <section class="setting-block">
          <div class="block-head">
            <h4 class="block-title">
              GitHub App 配置
            </h4>
            <span class="block-tip">私钥与 Webhook Secret 只写不读；已配置时留空保存不会覆盖</span>
          </div>

          <div v-loading="settingsLoading" class="block-body">
            <el-empty v-if="settingsFailed" description="GitHub App 配置加载失败，请稍后重试" :image-size="isMobile ? 90 : undefined">
              <el-button type="primary" @click="loadAppSettings()">
                重试
              </el-button>
            </el-empty>

            <template v-else>
              <el-alert
                v-if="!canWrite"
                type="info"
                :closable="false"
                show-icon
                title="当前账号没有 settings 权限，仅可只读查看 GitHub App 配置"
                class="readonly-alert"
              />

              <el-alert
                v-else-if="!appSettings?.app_id"
                type="info"
                :closable="false"
                show-icon
                title="尚未配置 GitHub App，填写 App ID、App slug 与密钥后保存即可生成安装授权链接"
                class="readonly-alert"
              />

              <!-- 只读：不展示密钥输入与保存 -->
              <el-descriptions v-if="!canWrite" :column="isMobile ? 1 : 2" border class="readonly-desc">
                <el-descriptions-item label="App ID">
                  {{ appSettings?.app_id ?? "—" }}
                </el-descriptions-item>
                <el-descriptions-item label="App slug">
                  {{ appSettings?.app_slug || "—" }}
                </el-descriptions-item>
                <el-descriptions-item label="私钥">
                  <el-tag size="small" :type="appSettings?.private_key_configured ? 'success' : 'info'">
                    {{ appSettings?.private_key_configured ? "已配置" : "未配置" }}
                  </el-tag>
                </el-descriptions-item>
                <el-descriptions-item label="Webhook Secret">
                  <el-tag size="small" :type="appSettings?.webhook_secret_configured ? 'success' : 'info'">
                    {{ appSettings?.webhook_secret_configured ? "已配置" : "未配置" }}
                  </el-tag>
                </el-descriptions-item>
                <el-descriptions-item label="回调地址" :span="isMobile ? 1 : 2">
                  <span class="break-all">{{ appSettings?.callback_url || "—" }}</span>
                </el-descriptions-item>
              </el-descriptions>

              <!-- 可编辑：密钥输入不显示已保存明文 -->
              <el-form
                v-else
                ref="settingsFormRef"
                :model="appForm"
                :rules="appRules"
                label-position="top"
                class="config-form"
              >
                <div class="config-grid">
                  <el-form-item label="App ID" prop="app_id">
                    <el-input-number
                      v-model="appForm.app_id"
                      :min="1"
                      :precision="0"
                      :controls="false"
                      placeholder="GitHub App ID（正整数）"
                      class="form-control"
                    />
                  </el-form-item>
                  <el-form-item label="App slug" prop="app_slug">
                    <el-input v-model="appForm.app_slug" placeholder="GitHub App 安装页 slug" class="form-control" />
                  </el-form-item>

                  <el-form-item prop="private_key" class="grid-full">
                    <template #label>
                      <span class="field-label">
                        私钥
                        <el-tag size="small" :type="appSettings?.private_key_configured ? 'success' : 'info'">
                          {{ appSettings?.private_key_configured ? "已配置" : "未配置" }}
                        </el-tag>
                      </span>
                    </template>
                    <el-input
                      v-model="appForm.private_key"
                      type="textarea"
                      :rows="4"
                      :class="{ 'is-masked': !!appForm.private_key && !privateKeyVisible }"
                      placeholder="粘贴 PEM 私钥；已配置则留空不修改"
                      autocomplete="new-password"
                      spellcheck="false"
                      class="secret-textarea"
                    />
                    <div class="field-hint">
                      <span>私钥只写不读，保存后不回显</span>
                      <el-button v-if="appForm.private_key" link type="primary" size="small" @click="privateKeyVisible = !privateKeyVisible">
                        {{ privateKeyVisible ? "隐藏内容" : "显示内容" }}
                      </el-button>
                    </div>
                  </el-form-item>

                  <el-form-item prop="webhook_secret">
                    <template #label>
                      <span class="field-label">
                        Webhook Secret
                        <el-tag size="small" :type="appSettings?.webhook_secret_configured ? 'success' : 'info'">
                          {{ appSettings?.webhook_secret_configured ? "已配置" : "未配置" }}
                        </el-tag>
                      </span>
                    </template>
                    <el-input
                      v-model="appForm.webhook_secret"
                      type="password"
                      show-password
                      autocomplete="new-password"
                      placeholder="已配置则留空不修改"
                    />
                  </el-form-item>
                  <el-form-item label="回调地址（只读）">
                    <el-input :model-value="appSettings?.callback_url || ''" readonly placeholder="保存后由平台生成" />
                  </el-form-item>
                </div>

                <div class="form-actions">
                  <el-button type="primary" :loading="settingsSaving" @click="submitAppSettings">
                    保存配置
                  </el-button>
                  <el-button :disabled="settingsSaving" @click="resetAppForm">
                    重置
                  </el-button>
                </div>
              </el-form>
            </template>
          </div>
        </section>

        <!-- GitHub App 安装（只读） -->
        <section class="setting-block setting-block-next">
          <div class="block-head">
            <h4 class="block-title">
              GitHub App 安装
            </h4>
            <span class="block-tip">安装记录由 GitHub 授权回调自动写入，此处仅供查看</span>
          </div>

          <div v-loading="installationsLoading" class="block-body">
            <el-empty v-if="installationsFailed" description="安装记录加载失败，请稍后重试" :image-size="isMobile ? 90 : undefined">
              <el-button type="primary" @click="loadInstallations()">
                重试
              </el-button>
            </el-empty>
            <el-empty v-else-if="!installations.length && !installationsLoading" description="暂无 GitHub App 安装记录" :image-size="isMobile ? 90 : undefined" />

            <!-- 桌面端：表格 -->
            <el-table v-else-if="!isMobile" :data="installations" border>
              <el-table-column prop="installation_id" label="Installation ID" min-width="150" />
              <el-table-column prop="owner" label="Owner" min-width="140" show-overflow-tooltip />
              <el-table-column label="授权仓库" min-width="220">
                <template #default="{ row }">
                  <template v-if="row.repos.length">
                    <el-tag v-for="repo in row.repos" :key="repo" size="small" type="info" class="repo-tag">
                      {{ repo }}
                    </el-tag>
                  </template>
                  <span v-else class="muted">—</span>
                </template>
              </el-table-column>
              <el-table-column label="状态" width="100">
                <template #default="{ row }">
                  <el-tag size="small" :type="statusMeta(row.status).type">
                    {{ statusMeta(row.status).text }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="创建时间" width="170">
                <template #default="{ row }">
                  {{ row.created_at ? formatDateTime(row.created_at) : "—" }}
                </template>
              </el-table-column>
              <el-table-column label="更新时间" width="170">
                <template #default="{ row }">
                  {{ row.updated_at ? formatDateTime(row.updated_at) : "—" }}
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
                <div class="mobile-card-meta">
                  <span>创建：{{ item.created_at ? formatDateTime(item.created_at) : "—" }}</span>
                  <span>更新：{{ item.updated_at ? formatDateTime(item.updated_at) : "—" }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </template>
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
.setting-block-next {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px dashed var(--el-border-color-lighter);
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
.readonly-alert {
  margin-bottom: 12px;
}
.readonly-desc {
  margin-top: 4px;
}
.break-all {
  overflow-wrap: anywhere;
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
.config-form {
  padding-top: 4px;
}
.config-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.grid-full {
  grid-column: 1 / -1;
}
.field-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.field-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  margin-top: 4px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.form-control {
  width: 100%;
}
// 私钥 textarea 密码态：仅在已输入且未选择显示时遮罩（占位提示保持可读）
.secret-textarea.is-masked :deep(.el-textarea__inner) {
  -webkit-text-security: disc;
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
  .config-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .grid-full {
    grid-column: auto;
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
  .mobile-card-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  :deep(.el-input__wrapper) {
    min-height: 44px;
  }
}
</style>
