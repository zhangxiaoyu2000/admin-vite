<script lang="ts" setup>
import type {
  CreateProjectRoleRequestData,
  ProjectRepoItem,
  ProjectRoleItem,
  RoleKey,
  RoleResourceSpec,
  RoleSession,
  RoleSkillRef,
  RoleTemplateItem,
  SkillItem,
  UpdateProjectRoleRequestData
} from "@@/apis/platform/type"
import type { FormInstance, FormRules } from "element-plus"
import { createProjectRoleApi, listProjectReposApi, listProjectRolesApi, listRoleTemplatesApi, listSkillsApi, updateProjectRoleApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"

/**
 * 项目详情 · 角色与技能页签
 * - 挂载：项目详情页（由 #105 以页签形式挂载），props 仅 projectId
 * - 数据：GET /v1/platform/projects/{id}/roles；模板/技能/仓库分别取自 role-templates、skills、repos
 * - 能力：角色列表（key/启用/技能版本/仓库/session/model_policy/资源）、
 *   新建角色（模板或空白 + 技能版本 + 仓库多选 + session）、编辑（启停开关与技能版本）、保存后刷新
 * - 角色 key 只来自契约枚举 RoleKey 或角色模板，界面不提供自由输入
 * - 权限：无角色配置权限时只读（隐藏新建/编辑/启停），仅展示列表
 * - 错误提示由拦截器统一弹出；本组件 catch 只维护 loading/失败态，不静默吞错
 * - 桌面端（>=992px）表格；移动端（isMobile）单列卡片，操作按钮 ≥44px
 */
const props = defineProps<{ projectId: number }>()

const { isMobile } = useDevice()

// #region 枚举与展示映射

/** 角色 key 中文标签（05 §3.2 枚举；仅展示用，提交值始终是枚举原值） */
const ROLE_KEY_LABELS: Record<RoleKey, string> = {
  requirement_analyst: "需求分析",
  frontend_dev: "前端开发",
  backend_dev: "后端开发",
  code_reviewer: "代码审核",
  release_manager: "发版管理"
}

/** 新建时可选的角色 key（只开放契约枚举，禁止自造 key） */
const ROLE_KEY_OPTIONS = (Object.keys(ROLE_KEY_LABELS) as RoleKey[]).map(key => ({ value: key, label: ROLE_KEY_LABELS[key] }))

/** session 模式中文标签（05 §3.2） */
const SESSION_LABELS: Record<RoleSession, string> = {
  on_demand: "按需启动",
  long_lived: "常驻会话"
}

/** 角色 key 展示：命中枚举转中文，未命中（历史/异常数据）原样展示 */
function roleKeyLabel(key: string) {
  return (ROLE_KEY_LABELS as Record<string, string>)[key] ?? key
}

/** session 展示：命中枚举转中文，未命中原样展示 */
function sessionLabel(session: string) {
  return (SESSION_LABELS as Record<string, string>)[session] ?? session
}

/** model_policy 展示：契约类型为字符串；模板/环境返回对象时按压缩 JSON 展示 */
function formatModelPolicy(policy: unknown) {
  if (!policy) {
    return "—"
  }
  return typeof policy === "string" ? policy : JSON.stringify(policy)
}

/** 资源覆盖展示（memory_mb/cpu_cores/disk_gb），未配置显示「默认」 */
function formatResource(resource?: RoleResourceSpec) {
  if (!resource) {
    return "默认"
  }
  const parts: string[] = []
  if (resource.memory_mb !== undefined) {
    parts.push(`${resource.memory_mb} MiB`)
  }
  if (resource.cpu_cores !== undefined) {
    parts.push(`${resource.cpu_cores} 核`)
  }
  if (resource.disk_gb !== undefined) {
    parts.push(`${resource.disk_gb} GiB`)
  }
  return parts.length ? parts.join(" / ") : "默认"
}

/** 技能展示：id@version */
function skillText(skill: RoleSkillRef) {
  return skill.version ? `${skill.id}@${skill.version}` : skill.id
}

/** 仓库展示：优先匹配项目仓库全名（兼容仅给出仓库 ID 的历史数据），未命中原样展示 */
function repoLabel(value: string) {
  const repo = repos.value.find(item => item.full_name === value || String(item.repo_id) === value)
  return repo?.full_name ?? value
}
// #endregion

// #region 列表加载

const loading = ref(false)

/** 非静默加载失败标记：展示失败态与重试入口 */
const failed = ref(false)

const roles = ref<ProjectRoleItem[]>([])

/** 角色模板（新建时选择，决定 key/技能/session/model_policy 初值） */
const templates = ref<RoleTemplateItem[]>([])

/** 技能市场技能（提供 latest_version 作为默认版本） */
const skills = ref<SkillItem[]>([])

/** 项目仓库（角色绑定的仓库多选） */
const repos = ref<ProjectRepoItem[]>([])

/** 是否具备角色配置权限（无则整页只读） */
const canEdit = computed(() => checkPermission(["admin", "cd:manage"]))

/** 拉取角色列表与表单依赖数据；silent 为 true 时用于保存后的静默重拉（失败保留旧数据） */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    const [roleList, templateList, skillList, repoList] = await Promise.all([
      listProjectRolesApi(props.projectId),
      listRoleTemplatesApi(),
      listSkillsApi(),
      listProjectReposApi(props.projectId)
    ])
    roles.value = roleList
    templates.value = templateList
    skills.value = skillList
    repos.value = repoList
    failed.value = false
  } catch {
    // 拦截器已自动弹错；非静默失败清空列表并展示重试，静默刷新失败保留旧数据
    if (!silent) {
      roles.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}
// #endregion

// #region 启停切换

/** 正在切换启停的角色 ID（同一时间只允许一个切换请求） */
const togglingRoleId = ref<number | null>(null)

/** 切换角色启用状态：成功后静默重拉列表 */
async function toggleEnabled(role: ProjectRoleItem, value: boolean) {
  togglingRoleId.value = role.role_id
  try {
    await updateProjectRoleApi(props.projectId, role.role_id, { enabled: value })
    ElMessage.success(value ? "角色已启用" : "角色已停用")
    await load(true)
  } catch {
    // 拦截器已自动弹错；开关保持原值（列表数据未乐观更新）
  } finally {
    togglingRoleId.value = null
  }
}
// #endregion

// #region 新建 / 编辑弹窗

/** 弹窗表单状态：flat 展开资源字段，避免 undefined 对象判空 */
interface RoleFormState {
  /** 模板 ID（0=空白角色） */
  templateId: number
  key: RoleKey
  enabled: boolean
  skills: RoleSkillRef[]
  repos: string[]
  session: RoleSession
  model_policy: string
  memory_mb?: number
  cpu_cores?: number
  disk_gb?: number
}

const dialogVisible = ref(false)

const dialogMode = ref<"create" | "edit">("create")

const saving = ref(false)

/** 编辑中的角色 ID（新建时为 null） */
const editingRoleId = ref<number | null>(null)

/** 空白表单初值 */
function blankForm(): RoleFormState {
  return {
    templateId: 0,
    key: "requirement_analyst",
    enabled: true,
    skills: [],
    repos: [],
    session: "on_demand",
    model_policy: ""
  }
}

const form = ref<RoleFormState>(blankForm())

/** 弹窗表单实例与校验规则（model_policy 创建时必填） */
const formRef = ref<FormInstance>()

const formRules: FormRules = {
  model_policy: [{
    validator: (_rule, value: string, callback: (error?: Error) => void) => {
      if (dialogMode.value === "create" && !String(value ?? "").trim()) {
        return callback(new Error("请填写 model_policy"))
      }
      callback()
    },
    trigger: "blur"
  }],
  skills: [{
    validator: (_rule, value: RoleSkillRef[], callback: (error?: Error) => void) => {
      if (dialogMode.value === "create" && (!Array.isArray(value) || !value.some(skill => skill.id))) {
        return callback(new Error("请至少绑定一个技能"))
      }
      callback()
    },
    trigger: "change"
  }]
}

/** 保存后 manifest 变化提示：技能 id + version 列表 */
const manifestHint = computed(() => {
  const items = form.value.skills.filter(skill => skill.id)
  return items.length ? items.map(skillText).join("、") : "当前未绑定技能"
})

/** 打开新建弹窗 */
function openCreate() {
  dialogMode.value = "create"
  editingRoleId.value = null
  form.value = blankForm()
  dialogVisible.value = true
}

/** 打开编辑弹窗：只编辑启用状态与技能版本（其余字段只读展示） */
function openEdit(role: ProjectRoleItem) {
  dialogMode.value = "edit"
  editingRoleId.value = role.role_id
  form.value = {
    templateId: 0,
    key: role.key,
    enabled: role.enabled,
    skills: role.skills.map(skill => ({ ...skill })),
    repos: [...role.repos],
    session: role.session === "long_lived" ? "long_lived" : "on_demand",
    model_policy: formatModelPolicy(role.model_policy),
    memory_mb: role.resource?.memory_mb,
    cpu_cores: role.resource?.cpu_cores,
    disk_gb: role.resource?.disk_gb
  }
  dialogVisible.value = true
}

/** 选择模板后回填 key/技能/session/model_policy；0 表示为空白角色 */
function applyTemplate(templateId: number) {
  const template = templates.value.find(item => item.id === templateId)
  if (!template) {
    form.value.key = "requirement_analyst"
    form.value.skills = []
    form.value.session = "on_demand"
    form.value.model_policy = ""
    return
  }
  form.value.key = template.key
  form.value.skills = template.skills.map(skill => ({ ...skill }))
  form.value.session = template.session === "long_lived" ? "long_lived" : "on_demand"
  form.value.model_policy = formatModelPolicy(template.model_policy)
}

/** 技能下拉选项 */
const skillOptions = computed(() => skills.value.map(skill => ({ value: skill.id, label: `${skill.name}（${skill.id}）` })))

/** 指定技能的可选版本：仅技能市场 latest_version 与该行当前版本（平台未提供版本列表接口） */
function versionOptions(skillId: string, current: string) {
  const latest = skills.value.find(skill => skill.id === skillId)?.latest_version
  return Array.from(new Set([latest, current].filter((version): version is string => Boolean(version))))
}

/** 新增一行技能 */
function addSkillRow() {
  form.value.skills.push({ id: "", version: "" })
}

/** 移除一行技能 */
function removeSkillRow(index: number) {
  form.value.skills.splice(index, 1)
}

/** 选择技能后默认填入 latest_version */
function onSkillChange(skill: RoleSkillRef) {
  skill.version = skills.value.find(item => item.id === skill.id)?.latest_version ?? ""
}

/** 组装资源覆盖：三项均未填写则不发送 resource */
function buildResource(): RoleResourceSpec | undefined {
  const resource: RoleResourceSpec = {}
  if (form.value.memory_mb !== undefined) {
    resource.memory_mb = form.value.memory_mb
  }
  if (form.value.cpu_cores !== undefined) {
    resource.cpu_cores = form.value.cpu_cores
  }
  if (form.value.disk_gb !== undefined) {
    resource.disk_gb = form.value.disk_gb
  }
  return Object.keys(resource).length ? resource : undefined
}

/** 表单里有效技能行（id 与 version 都必填） */
function validSkills(): RoleSkillRef[] {
  return form.value.skills.filter(skill => skill.id)
}

/** 保存：新建走 POST，编辑走 PATCH（仅 enabled 与 skills） */
async function save() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const skillsPayload = validSkills()
  if (!skillsPayload.length) {
    ElMessage.warning("请至少绑定一个技能")
    return
  }
  if (!form.value.model_policy.trim()) {
    ElMessage.warning("请填写 model_policy")
    return
  }
  const emptyVersion = skillsPayload.find(skill => !skill.version)
  if (emptyVersion) {
    ElMessage.warning(`请为技能「${emptyVersion.id}」选择版本`)
    return
  }
  saving.value = true
  try {
    if (dialogMode.value === "create") {
      const payload: CreateProjectRoleRequestData = {
        key: form.value.key,
        enabled: form.value.enabled,
        skills: skillsPayload,
        repos: form.value.repos,
        session: form.value.session,
        model_policy: form.value.model_policy
      }
      const resource = buildResource()
      if (resource) {
        payload.resource = resource
      }
      await createProjectRoleApi(props.projectId, payload)
      ElMessage.success("角色已创建，manifest 版本将递增")
    } else if (editingRoleId.value !== null) {
      const payload: UpdateProjectRoleRequestData = {
        enabled: form.value.enabled,
        skills: skillsPayload
      }
      await updateProjectRoleApi(props.projectId, editingRoleId.value, payload)
      ElMessage.success("角色已保存，manifest 版本将递增")
    }
    dialogVisible.value = false
    await load(true)
  } catch {
    // 拦截器已自动弹错；保留弹窗内容，用户可修正后重试
  } finally {
    saving.value = false
  }
}
// #endregion

onMounted(() => load())

watch(() => props.projectId, () => load())
</script>

<template>
  <div class="roles-tab">
    <el-alert
      v-if="!canEdit"
      type="info"
      :closable="false"
      show-icon
      title="当前账号无角色配置权限，仅可查看角色与技能绑定。"
      class="roles-alert"
    />
    <el-alert
      v-else
      type="warning"
      :closable="false"
      show-icon
      title="技能 id 与版本的变更会写入角色 manifest，触发 manifest 版本递增并下发盒子。"
      class="roles-alert"
    />

    <!-- 桌面端：表格 -->
    <el-card v-if="!isMobile" shadow="never">
      <template #header>
        <div class="card-header">
          <span>角色与技能</span>
          <div>
            <el-button v-if="canEdit" type="primary" size="small" @click="openCreate">
              新建角色
            </el-button>
            <el-button size="small" :loading="loading" @click="load()">
              刷新
            </el-button>
          </div>
        </div>
      </template>

      <el-table v-if="loading || roles.length" v-loading="loading" :data="roles" border>
        <el-table-column label="角色" min-width="150">
          <template #default="{ row }">
            <div class="role-name">
              {{ roleKeyLabel(row.key) }}
            </div>
            <div class="role-key">
              {{ row.key }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="启用" width="100" align="center">
          <template #default="{ row }">
            <el-switch
              v-if="canEdit"
              :model-value="row.enabled"
              :loading="togglingRoleId === row.role_id"
              :disabled="togglingRoleId !== null"
              @change="value => toggleEnabled(row as ProjectRoleItem, Boolean(value))"
            />
            <el-tag v-else size="small" :type="row.enabled ? 'success' : 'info'">
              {{ row.enabled ? "已启用" : "已停用" }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="技能与版本" min-width="210">
          <template #default="{ row }">
            <div class="skill-tags">
              <el-tag v-for="skill in row.skills" :key="`${skill.id}@${skill.version}`" size="small" type="info">
                {{ skillText(skill) }}
              </el-tag>
              <span v-if="!row.skills.length" class="muted">未绑定</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="绑定仓库" min-width="200">
          <template #default="{ row }">
            <div v-if="row.repos.length" class="repo-list">
              <span v-for="repo in row.repos" :key="repo" class="repo-item">{{ repoLabel(repo) }}</span>
            </div>
            <span v-else class="muted">项目全部仓库</span>
          </template>
        </el-table-column>
        <el-table-column label="会话模式" width="110">
          <template #default="{ row }">
            {{ sessionLabel(row.session) }}
          </template>
        </el-table-column>
        <el-table-column label="模型策略" min-width="140">
          <template #default="{ row }">
            <span class="model-policy">{{ formatModelPolicy(row.model_policy) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="资源配置" min-width="170">
          <template #default="{ row }">
            {{ formatResource(row.resource) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button v-if="canEdit" size="small" link type="primary" @click="openEdit(row as ProjectRoleItem)">
              编辑
            </el-button>
            <span v-else class="muted">只读</span>
          </template>
        </el-table-column>
      </el-table>

      <el-empty v-else-if="failed" description="加载失败，请稍后重试">
        <el-button type="primary" @click="load()">
          重试
        </el-button>
      </el-empty>
      <el-empty v-else description="暂无角色">
        <el-button v-if="canEdit" type="primary" @click="openCreate">
          新建角色
        </el-button>
      </el-empty>
    </el-card>

    <!-- 移动端：单列卡片 -->
    <div v-else class="roles-mobile">
      <div class="mobile-head">
        <h2 class="mobile-title">
          角色与技能
        </h2>
        <span class="mobile-count">共 {{ roles.length }} 个</span>
      </div>

      <div class="mobile-ops">
        <el-button v-if="canEdit" type="primary" class="mobile-op-btn" @click="openCreate">
          新建角色
        </el-button>
        <el-button class="mobile-op-btn" :loading="loading" @click="load()">
          刷新
        </el-button>
      </div>

      <template v-if="loading">
        <div v-for="n in 2" :key="n" class="mobile-card">
          <el-skeleton :rows="4" animated />
        </div>
      </template>
      <el-empty v-else-if="failed" description="加载失败，请稍后重试" :image-size="90">
        <el-button type="primary" @click="load()">
          重试
        </el-button>
      </el-empty>
      <el-empty v-else-if="!roles.length" description="暂无角色" :image-size="90">
        <el-button v-if="canEdit" type="primary" @click="openCreate">
          新建角色
        </el-button>
      </el-empty>
      <template v-else>
        <div v-for="role in roles" :key="role.role_id" class="mobile-card">
          <div class="mobile-card-head">
            <span class="mobile-card-title">{{ roleKeyLabel(role.key) }}</span>
            <el-tag size="small" :type="role.enabled ? 'success' : 'info'">
              {{ role.enabled ? "已启用" : "已停用" }}
            </el-tag>
          </div>
          <div class="mobile-card-sub">
            {{ role.key }}
          </div>

          <div class="mobile-field">
            <span class="mobile-label">技能</span>
            <div class="skill-tags">
              <el-tag v-for="skill in role.skills" :key="`${skill.id}@${skill.version}`" size="small" type="info">
                {{ skillText(skill) }}
              </el-tag>
              <span v-if="!role.skills.length" class="muted">未绑定</span>
            </div>
          </div>
          <div class="mobile-field">
            <span class="mobile-label">仓库</span>
            <span v-if="role.repos.length">{{ role.repos.map(repoLabel).join("、") }}</span>
            <span v-else class="muted">项目全部仓库</span>
          </div>
          <div class="mobile-field">
            <span class="mobile-label">会话</span>
            <span>{{ sessionLabel(role.session) }}</span>
          </div>
          <div class="mobile-field">
            <span class="mobile-label">模型策略</span>
            <span class="model-policy">{{ formatModelPolicy(role.model_policy) }}</span>
          </div>
          <div class="mobile-field">
            <span class="mobile-label">资源</span>
            <span>{{ formatResource(role.resource) }}</span>
          </div>

          <div v-if="canEdit" class="mobile-card-actions">
            <el-switch
              :model-value="role.enabled"
              :loading="togglingRoleId === role.role_id"
              :disabled="togglingRoleId !== null"
              active-text="启用"
              @change="value => toggleEnabled(role, Boolean(value))"
            />
            <el-button class="mobile-card-btn" @click="openEdit(role)">
              编辑
            </el-button>
          </div>
        </div>
      </template>
    </div>

    <!-- 新建 / 编辑角色 -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'create' ? '新建角色' : '编辑角色'"
      :width="isMobile ? '100%' : '620px'"
      :fullscreen="isMobile"
      destroy-on-close
      class="role-dialog"
    >
      <el-form ref="formRef" :model="form" :rules="formRules" :label-position="isMobile ? 'top' : 'right'" label-width="110px">
        <el-form-item v-if="dialogMode === 'create'" label="角色模板">
          <el-select v-model="form.templateId" placeholder="选择模板或空白角色" class="full-width" @change="applyTemplate">
            <el-option :value="0" label="空白角色（手动配置）" />
            <el-option v-for="template in templates" :key="template.id" :value="template.id" :label="`${template.name}（${roleKeyLabel(template.key)}）`" />
          </el-select>
        </el-form-item>
        <el-form-item label="角色 key" required>
          <el-select
            v-if="dialogMode === 'create'"
            v-model="form.key"
            :disabled="form.templateId !== 0"
            class="full-width"
          >
            <el-option v-for="item in ROLE_KEY_OPTIONS" :key="item.value" :value="item.value" :label="`${item.label}（${item.value}）`" />
          </el-select>
          <span v-else>{{ roleKeyLabel(form.key) }}（{{ form.key }}）</span>
          <div class="form-tip">
            key 只能来自契约枚举或角色模板，不可自定义。
          </div>
        </el-form-item>
        <el-form-item label="启用状态">
          <el-switch v-model="form.enabled" />
        </el-form-item>
        <el-form-item v-if="dialogMode === 'create'" label="会话模式">
          <el-radio-group v-model="form.session">
            <el-radio value="on_demand">
              按需启动
            </el-radio>
            <el-radio value="long_lived">
              常驻会话
            </el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-else label="会话模式">
          <span>{{ sessionLabel(form.session) }}</span>
        </el-form-item>

        <el-form-item label="技能与版本" prop="skills" required>
          <div class="skill-editor">
            <div v-for="(skill, index) in form.skills" :key="index" class="skill-row">
              <el-select v-model="skill.id" placeholder="选择技能" class="skill-select" @change="onSkillChange(skill)">
                <el-option v-for="item in skillOptions" :key="item.value" :value="item.value" :label="item.label" />
              </el-select>
              <el-select v-model="skill.version" placeholder="版本" class="version-select" filterable allow-create default-first-option>
                <el-option v-for="version in versionOptions(skill.id, skill.version)" :key="version" :value="version" :label="version" />
              </el-select>
              <el-button link type="danger" @click="removeSkillRow(index)">
                移除
              </el-button>
            </div>
            <el-button size="small" @click="addSkillRow">
              添加技能
            </el-button>
            <div class="form-tip">
              默认取技能市场 latest_version，也可直接输入其它版本号。
            </div>
          </div>
        </el-form-item>

        <template v-if="dialogMode === 'create'">
          <el-form-item label="绑定仓库">
            <el-select v-model="form.repos" multiple placeholder="不选表示项目全部仓库" class="full-width">
              <el-option v-for="repo in repos" :key="repo.repo_id" :value="repo.full_name" :label="repo.full_name" />
            </el-select>
          </el-form-item>
          <el-form-item label="模型策略" prop="model_policy" required>
            <el-input v-model="form.model_policy" placeholder="model_policy key，例如 default" />
          </el-form-item>
          <el-form-item label="资源配置">
            <div class="resource-row">
              <el-input-number v-model="form.memory_mb" :min="1" :controls="false" placeholder="内存 MiB" />
              <el-input-number v-model="form.cpu_cores" :min="0.1" :step="0.5" :controls="false" placeholder="CPU 核数" />
              <el-input-number v-model="form.disk_gb" :min="1" :controls="false" placeholder="磁盘 GiB" />
            </div>
            <div class="form-tip">
              留空表示使用项目默认资源。
            </div>
          </el-form-item>
        </template>
        <template v-else>
          <el-form-item label="绑定仓库">
            <span v-if="form.repos.length">{{ form.repos.map(repoLabel).join("、") }}</span>
            <span v-else class="muted">项目全部仓库</span>
          </el-form-item>
          <el-form-item label="模型策略">
            <span class="model-policy">{{ formatModelPolicy(form.model_policy) }}</span>
          </el-form-item>
          <el-form-item label="资源配置">
            <span>{{ formatResource({ memory_mb: form.memory_mb, cpu_cores: form.cpu_cores, disk_gb: form.disk_gb }) }}</span>
          </el-form-item>
        </template>

        <el-alert
          type="warning"
          :closable="false"
          show-icon
          class="manifest-alert"
          title="保存后 manifest 版本将递增"
          :description="`技能 id + version：${manifestHint}`"
        />
      </el-form>

      <template #footer>
        <div class="dialog-footer">
          <el-button @click="dialogVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="saving" @click="save">
            保存
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.roles-alert {
  margin-bottom: 12px;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.role-name {
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.role-key {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  overflow-wrap: anywhere;
}
.skill-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.repo-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.repo-item {
  font-size: 13px;
  overflow-wrap: anywhere;
}
.model-policy {
  overflow-wrap: anywhere;
}
.muted {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.full-width {
  width: 100%;
}
.form-tip {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}
.skill-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}
.skill-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}
.skill-select {
  flex: 1;
  min-width: 0;
}
.version-select {
  width: 140px;
  flex-shrink: 0;
}
.resource-row {
  display: flex;
  gap: 8px;
  width: 100%;
}
.resource-row :deep(.el-input-number) {
  flex: 1;
  min-width: 0;
}
.manifest-alert {
  margin-top: 8px;
}

// #region 移动端
.roles-mobile {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
}
.mobile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mobile-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.mobile-count {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.mobile-ops {
  display: flex;
  gap: 8px;
}
// 触摸目标 ≥44px，按钮均分一行
.mobile-op-btn {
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
  overflow-wrap: anywhere;
}
.mobile-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  color: var(--el-text-color-regular);
  overflow-wrap: anywhere;
}
.mobile-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.mobile-card-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
}
.mobile-card-btn {
  min-height: 44px;
  margin: 0;
}
// #endregion

// 全屏弹窗（移动端）：头尾固定，仅表单主体滚动
:global(.role-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.role-dialog.is-fullscreen .el-dialog__header),
:global(.role-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.role-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

@media (max-width: 991px) {
  .skill-row {
    flex-wrap: wrap;
  }
  .version-select {
    width: 100%;
  }
  .resource-row {
    flex-direction: column;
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
