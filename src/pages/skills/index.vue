<script lang="ts" setup>
import type { CreateSkillRequestData, SkillItem, SkillVersionItem } from "@@/apis/platform/type"
import type { FormInstance, FormRules } from "element-plus"
import { createSkillApi, downloadSkillVersionApi, listSkillsApi, uploadSkillVersionApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"

/**
 * 技能市场（独立页面，路由由 #126 注册为 /skills）
 * - 数据：GET /v1/platform/skills；新建 POST /v1/platform/skills；
 *   版本上传 POST /v1/platform/skills/{id}/versions（multipart：version + manifest.yaml + package）
 * - 权限：checkPermission(["admin", "settings"]) 控制新建/上传入口；无权限时只读（仍可下载最新版本）
 * - 失败态：列表加载失败展示重试；上传失败保留弹窗，错误提示由拦截器统一负责
 * - 移动端（<992px，useDevice().isMobile）：表格切换为单列卡片，弹窗全屏，按钮触摸目标 ≥44px
 */
const { isMobile } = useDevice()

// 管理员（或具备 settings 权限）才可新建技能与上传版本
const canWrite = computed(() => checkPermission(["admin", "settings"]))

// 技能 ID 仅允许小写字母、数字与连字符，且不能以连字符开头或结尾
const SKILL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// #region 技能列表
const loading = ref(false)

/** 非静默失败标记：展示失败态与重试按钮 */
const failed = ref(false)

const skills = ref<SkillItem[]>([])

/** 下载中的技能 ID，用于行内按钮 loading */
const downloadingId = ref<string | null>(null)

/** 获取技能列表；silent 为 true 时用于写操作后的静默刷新，失败不打断当前展示 */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    skills.value = await listSkillsApi()
  } catch {
    // 错误提示由拦截器统一负责，这里只维护列表失败态
    if (!silent) {
      skills.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}

/** 字节数转友好格式：小于 1KB 用 B，小于 1MB 用 KB，其余用 MB */
function formatSize(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  const kb = bytes / 1024
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`
  }
  return `${(kb / 1024).toFixed(2)} MB`
}

/** 下载技能最新版本包，文件名按「技能 ID-版本」生成 */
async function downloadLatest(skill: SkillItem) {
  if (!skill.latest_version) {
    return
  }
  downloadingId.value = skill.id
  try {
    const blob = await downloadSkillVersionApi(skill.id, skill.latest_version)
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `${skill.id}-${skill.latest_version}.zip`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  } catch {
    // 下载失败由拦截器统一提示
  } finally {
    downloadingId.value = null
  }
}
// #endregion

// #region 新建技能
const createVisible = ref(false)

const creating = ref(false)

const createFormRef = ref<FormInstance>()

const createForm = reactive<CreateSkillRequestData>({
  id: "",
  name: "",
  description: ""
})

const createRules: FormRules = {
  id: [
    { required: true, message: "请输入技能 ID", trigger: "blur" },
    { pattern: SKILL_ID_PATTERN, message: "仅允许小写字母、数字与连字符（-），且不能以连字符开头或结尾", trigger: "blur" }
  ],
  name: [
    { required: true, message: "请输入技能名称", trigger: "blur" }
  ]
}

function openCreate() {
  createVisible.value = true
}

/** 新建技能：成功后关闭弹窗并刷新列表；失败保留弹窗便于修改重试 */
async function submitCreate() {
  const valid = await createFormRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  creating.value = true
  try {
    await createSkillApi({
      id: createForm.id.trim(),
      name: createForm.name.trim(),
      description: createForm.description.trim()
    })
    ElMessage.success("技能创建成功")
    createVisible.value = false
    await load(true)
  } catch {
    // 失败（如 ID 重复 409）保留弹窗，错误提示由拦截器统一负责
  } finally {
    creating.value = false
  }
}

/** 关闭后清空表单与校验状态，避免下次打开残留 */
function resetCreateDialog() {
  createForm.id = ""
  createForm.name = ""
  createForm.description = ""
  createFormRef.value?.clearValidate()
}
// #endregion

// #region 上传版本
const uploadVisible = ref(false)

const uploading = ref(false)

/** 当前上传所属技能 ID */
const uploadSkillId = ref("")

const uploadFormRef = ref<FormInstance>()

const uploadForm = reactive({ version: "" })

const uploadRules: FormRules = {
  version: [
    { required: true, message: "请输入版本号", trigger: "blur" }
  ]
}

/** manifest.yaml 文件（原生 input 选择，auto-upload 由本页控制） */
const manifestFile = ref<File | null>(null)

/** package 文件 */
const packageFile = ref<File | null>(null)

const manifestInputRef = ref<HTMLInputElement>()

const packageInputRef = ref<HTMLInputElement>()

/** 上传成功回执（checksum / size_bytes 由服务端计算） */
const uploadResult = ref<SkillVersionItem | null>(null)

function openUpload(skill: SkillItem) {
  uploadSkillId.value = skill.id
  uploadForm.version = ""
  uploadResult.value = null
  uploadVisible.value = true
}

function onManifestChange(event: Event) {
  const input = event.target as HTMLInputElement
  manifestFile.value = input.files?.[0] ?? null
}

function onPackageChange(event: Event) {
  const input = event.target as HTMLInputElement
  packageFile.value = input.files?.[0] ?? null
}

function clearManifest() {
  manifestFile.value = null
  if (manifestInputRef.value) {
    manifestInputRef.value.value = ""
  }
}

function clearPackage() {
  packageFile.value = null
  if (packageInputRef.value) {
    packageInputRef.value.value = ""
  }
}

/** 上传版本：multipart 字段名按契约（version / manifest.yaml / package） */
async function submitUpload() {
  const valid = await uploadFormRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  if (!manifestFile.value) {
    ElMessage.warning("请选择 manifest.yaml 文件")
    return
  }
  if (!packageFile.value) {
    ElMessage.warning("请选择 package 文件")
    return
  }
  const formData = new FormData()
  formData.append("version", uploadForm.version.trim())
  formData.append("manifest.yaml", manifestFile.value)
  formData.append("package", packageFile.value)
  uploading.value = true
  try {
    uploadResult.value = await uploadSkillVersionApi(uploadSkillId.value, formData)
    ElMessage.success("版本上传成功")
    await load(true)
  } catch {
    // 失败保留弹窗与已选文件，错误提示由拦截器统一负责
  } finally {
    uploading.value = false
  }
}

/** 关闭后清空版本号、已选文件与上传回执 */
function resetUploadDialog() {
  uploadForm.version = ""
  uploadResult.value = null
  clearManifest()
  clearPackage()
  uploadFormRef.value?.clearValidate()
}
// #endregion

onMounted(() => load())
</script>

<template>
  <div class="app-container skills-page">
    <el-card shadow="never" class="skills-card">
      <template #header>
        <div class="card-header">
          <div class="card-title-group">
            <span class="card-title">技能市场</span>
            <el-tag v-if="!canWrite" size="small" type="info">
              只读
            </el-tag>
          </div>
          <div class="header-actions">
            <el-button v-if="canWrite" type="primary" size="small" @click="openCreate">
              新建技能
            </el-button>
            <el-button size="small" :loading="loading" @click="load()">
              刷新
            </el-button>
          </div>
        </div>
        <div class="page-desc">
          管理平台可下发的技能包：新建技能、上传不可覆盖的版本，并下载最新版本。
        </div>
      </template>

      <!-- 桌面端：表格 -->
      <template v-if="!isMobile">
        <el-table v-if="loading || skills.length" v-loading="loading" :data="skills" border>
          <el-table-column label="ID" min-width="150">
            <template #default="{ row }">
              <span class="skill-id">{{ row.id }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="name" label="名称" min-width="140" />
          <el-table-column label="描述" min-width="220" show-overflow-tooltip>
            <template #default="{ row }">
              {{ row.description || "—" }}
            </template>
          </el-table-column>
          <el-table-column label="最新版本" width="120">
            <template #default="{ row }">
              <span v-if="row.latest_version" class="version-text">{{ row.latest_version }}</span>
              <span v-else class="muted">暂无版本</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="170" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="canWrite"
                size="small"
                link
                type="primary"
                @click.stop="openUpload(row as SkillItem)"
              >
                上传版本
              </el-button>
              <el-button
                size="small"
                link
                :disabled="!row.latest_version || downloadingId !== null"
                :loading="downloadingId === row.id"
                @click.stop="downloadLatest(row as SkillItem)"
              >
                下载
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <el-empty v-else-if="failed" description="加载失败，请稍后重试">
          <el-button type="primary" @click="load()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else description="暂无技能" />
      </template>

      <!-- 移动端：单列卡片 -->
      <div v-else class="mobile-list">
        <template v-if="loading">
          <div v-for="n in 2" :key="n" class="mobile-card">
            <el-skeleton :rows="3" animated />
          </div>
        </template>
        <el-empty v-else-if="failed" description="加载失败，请稍后重试" :image-size="90">
          <el-button type="primary" @click="load()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else-if="!skills.length" description="暂无技能" :image-size="90" />
        <template v-else>
          <div v-for="skill in skills" :key="skill.id" class="mobile-card">
            <div class="mobile-card-head">
              <span class="mobile-card-title">{{ skill.name }}</span>
              <el-tag v-if="skill.latest_version" size="small">
                v{{ skill.latest_version }}
              </el-tag>
              <el-tag v-else size="small" type="info">
                暂无版本
              </el-tag>
            </div>
            <div class="mobile-card-sub">
              {{ skill.id }}
            </div>
            <div class="mobile-card-desc">
              {{ skill.description || "—" }}
            </div>
            <div class="mobile-card-actions">
              <el-button
                v-if="canWrite"
                class="mobile-card-btn"
                type="primary"
                plain
                @click="openUpload(skill)"
              >
                上传版本
              </el-button>
              <el-button
                class="mobile-card-btn"
                :disabled="!skill.latest_version || downloadingId !== null"
                :loading="downloadingId === skill.id"
                @click="downloadLatest(skill)"
              >
                下载最新版本
              </el-button>
            </div>
          </div>
        </template>
      </div>

      <div class="tips">
        技能版本不可覆盖，如需调整请使用新的版本号上传；校验和与包大小由服务端计算。
      </div>

      <!-- 新建技能 -->
      <el-dialog
        v-model="createVisible"
        title="新建技能"
        :width="isMobile ? '100%' : '520px'"
        :fullscreen="isMobile"
        destroy-on-close
        class="skills-dialog"
        @closed="resetCreateDialog"
      >
        <el-form
          ref="createFormRef"
          :model="createForm"
          :rules="createRules"
          :label-position="isMobile ? 'top' : 'right'"
          label-width="90px"
        >
          <el-form-item label="技能 ID" prop="id">
            <el-input v-model="createForm.id" placeholder="例如 frontend-pipeline" />
          </el-form-item>
          <el-form-item label="名称" prop="name">
            <el-input v-model="createForm.name" placeholder="技能名称" />
          </el-form-item>
          <el-form-item label="描述" prop="description">
            <el-input
              v-model="createForm.description"
              type="textarea"
              :rows="3"
              placeholder="技能用途说明（可选）"
            />
          </el-form-item>
        </el-form>
        <div class="form-tip">
          技能 ID 创建后不可修改，仅允许小写字母、数字与连字符（-）。
        </div>
        <template #footer>
          <div class="dialog-footer">
            <el-button :disabled="creating" @click="createVisible = false">
              取消
            </el-button>
            <el-button type="primary" :loading="creating" @click="submitCreate">
              创建
            </el-button>
          </div>
        </template>
      </el-dialog>

      <!-- 上传版本 -->
      <el-dialog
        v-model="uploadVisible"
        :title="`上传版本 · ${uploadSkillId}`"
        :width="isMobile ? '100%' : '560px'"
        :fullscreen="isMobile"
        destroy-on-close
        class="skills-dialog"
        @closed="resetUploadDialog"
      >
        <template v-if="!uploadResult">
          <el-alert
            type="warning"
            :closable="false"
            show-icon
            title="技能版本不可覆盖，如需调整请使用新的版本号上传。"
          />
          <el-form
            ref="uploadFormRef"
            :model="uploadForm"
            :rules="uploadRules"
            :label-position="isMobile ? 'top' : 'right'"
            label-width="110px"
            class="upload-form"
          >
            <el-form-item label="版本号" prop="version">
              <el-input v-model="uploadForm.version" placeholder="例如 1.0.0" />
            </el-form-item>
            <el-form-item label="manifest.yaml" required>
              <div class="file-row">
                <el-button @click="manifestInputRef?.click()">
                  选择文件
                </el-button>
                <span class="file-name">{{ manifestFile?.name || "未选择" }}</span>
                <el-button v-if="manifestFile" link type="danger" @click="clearManifest">
                  清除
                </el-button>
              </div>
              <input
                ref="manifestInputRef"
                type="file"
                accept=".yaml,.yml"
                class="file-input"
                @change="onManifestChange"
              >
            </el-form-item>
            <el-form-item label="package" required>
              <div class="file-row">
                <el-button @click="packageInputRef?.click()">
                  选择文件
                </el-button>
                <span class="file-name">{{ packageFile?.name || "未选择" }}</span>
                <el-button v-if="packageFile" link type="danger" @click="clearPackage">
                  清除
                </el-button>
              </div>
              <input
                ref="packageInputRef"
                type="file"
                class="file-input"
                @change="onPackageChange"
              >
            </el-form-item>
          </el-form>
        </template>
        <template v-else>
          <el-result icon="success" title="上传成功" sub-title="版本已写入，无法覆盖" />
          <el-descriptions :column="1" border>
            <el-descriptions-item label="技能 ID">
              {{ uploadResult.id }}
            </el-descriptions-item>
            <el-descriptions-item label="版本">
              {{ uploadResult.version }}
            </el-descriptions-item>
            <el-descriptions-item label="校验和">
              <span class="checksum">{{ uploadResult.checksum }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="包大小">
              {{ formatSize(uploadResult.size_bytes) }}
            </el-descriptions-item>
          </el-descriptions>
        </template>
        <template #footer>
          <div class="dialog-footer">
            <template v-if="!uploadResult">
              <el-button :disabled="uploading" @click="uploadVisible = false">
                取消
              </el-button>
              <el-button type="primary" :loading="uploading" @click="submitUpload">
                上传
              </el-button>
            </template>
            <el-button v-else type="primary" @click="uploadVisible = false">
              完成
            </el-button>
          </div>
        </template>
      </el-dialog>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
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
.page-desc {
  margin-top: 4px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.header-actions {
  display: flex;
  gap: 8px;
}
.skill-id,
.version-text {
  font-family: Consolas, Monaco, "Courier New", monospace;
  font-size: 12px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.tips {
  margin-top: 12px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.form-tip {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.upload-form {
  margin-top: 12px;
}
.file-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-height: 32px;
}
.file-name {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.file-input {
  display: none;
}
.checksum {
  font-family: Consolas, Monaco, "Courier New", monospace;
  font-size: 12px;
  word-break: break-all;
}
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

// 移动端（<992px）：页面留白收窄、卡片列表、按钮全宽、触摸目标 ≥44px
@media (max-width: 991px) {
  .skills-page {
    padding: 12px;
  }
  .header-actions .el-button {
    min-height: 40px;
  }
  .mobile-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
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
    overflow-wrap: anywhere;
  }
  .mobile-card-sub {
    font-family: Consolas, Monaco, "Courier New", monospace;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    overflow-wrap: anywhere;
  }
  .mobile-card-desc {
    font-size: 13px;
    color: var(--el-text-color-regular);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .mobile-card-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .mobile-card-btn {
    width: 100%;
    min-height: 44px;
    margin: 0;
  }
  .file-row .el-button {
    min-height: 44px;
  }
  .dialog-footer {
    flex-direction: column;
    gap: 8px;
  }
  .dialog-footer .el-button {
    width: 100%;
    min-height: 44px;
    margin: 0;
  }
  :deep(.el-input__wrapper),
  :deep(.el-textarea__inner) {
    min-height: 44px;
  }
}

// 全屏弹窗（移动端）：头尾固定，仅表单主体滚动
:global(.skills-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.skills-dialog.is-fullscreen .el-dialog__header),
:global(.skills-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.skills-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
</style>
