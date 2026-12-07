<script lang="ts" setup>
import type { AgentStateItem, BoxItem, HostItem, PlatformProjectDetailItem, ProjectMemberItem, RoleKey } from "@@/apis/platform/type"
import {
  destroyPlatformProjectApi,
  getPlatformProjectApi,
  listAgentStatesApi,
  listPlatformBoxesApi,
  listPlatformHostsApi,
  listProjectMembersApi,
  migratePlatformBoxApi,
  pausePlatformProjectApi,
  startPlatformProjectApi
} from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"
import { checkPermission } from "@@/utils/permission"
import { useUserStore } from "@/pinia/stores/user"
import GitHubAuthCard from "./GitHubAuthCard.vue"

/**
 * 项目详情 · 运行环境页签（#105）
 * - 挂载：项目详情页以 el-tabs 页签形式挂载，props 仅 projectId
 * - 状态：GET /v1/platform/projects/{id}（项目状态 / host_id / box_status / generation），
 *   容器明细取自 GET /v1/platform/boxes（按 project_id 匹配），主机名与在线状态取自 GET /v1/platform/hosts
 * - 生命周期：启动 / 暂停 / 销毁，均 ElMessageBox 二次确认后调 start/pause/destroy，成功后静默刷新
 * - 手动迁移：目标主机仅取「在线且非当前 host」，确认后调 migratePlatformBoxApi(box_id, { target_host_id })
 * - Agent 状态：GET /v1/platform/projects/{id}/agent-states，展示 role/state/issue/pr/message/updated_at
 * - GitHub 授权：内嵌 GitHubAuthCard（安装授权 / 仓库绑定 / 授权失效提示），本页只负责挂载
 * - 权限：checkPermission(["admin", "cd:manage"]) 且当前用户为项目成员时才展示生命周期与迁移；
 *   成员列表加载中或失败时无法判断身份，按只读展示
 * - 容器部署 / CD 钩子 / 部署日志在详情页「部署（CD）」页签管理；本页不提供 SSH 终端
 * - 错误提示由拦截器统一弹出；本组件 catch 只维护 loading / 失败重试，不静默吞错
 * - 移动端（isMobile）：状态与容器信息单列、Agent 状态表格转卡片，操作按钮 ≥44px
 */
const props = defineProps<{ projectId: number }>()

const emit = defineEmits<{
  /** 请求父级切换页签（跳转到「部署（CD）」查看容器部署与日志） */
  switchTab: [tab: string]
}>()

const { isMobile } = useDevice()

const userStore = useUserStore()

// #region 枚举展示映射

/** Element Plus 标签类型（仅用于区分视觉层级） */
type TagType = "primary" | "success" | "info" | "warning" | "danger"

/** 状态展示信息 */
interface StatusMeta {
  /** 中文文案 */
  label: string
  /** 标签类型 */
  type: TagType
}

/** 项目状态展示映射（含 destroying：契约未列枚举，按生命周期语义补充展示） */
const PROJECT_STATUS_META: Record<string, StatusMeta> = {
  creating: { label: "创建中", type: "warning" },
  running: { label: "运行中", type: "success" },
  paused: { label: "已暂停", type: "info" },
  offline: { label: "离线", type: "danger" },
  destroying: { label: "销毁中", type: "warning" },
  destroyed: { label: "已销毁", type: "info" },
  failed: { label: "异常", type: "danger" }
}

/** 盒子状态展示映射（04 §6.1 枚举） */
const BOX_STATE_META: Record<string, StatusMeta> = {
  creating: { label: "创建中", type: "warning" },
  starting: { label: "启动中", type: "warning" },
  running: { label: "运行中", type: "success" },
  paused: { label: "已暂停", type: "info" },
  stopping: { label: "停止中", type: "warning" },
  stopped: { label: "已停止", type: "info" },
  migrating: { label: "迁移中", type: "warning" },
  destroying: { label: "销毁中", type: "warning" },
  destroyed: { label: "已销毁", type: "info" },
  failed: { label: "异常", type: "danger" }
}

/** 主机状态展示映射（04 §3.1 枚举） */
const HOST_STATUS_META: Record<string, StatusMeta> = {
  online: { label: "在线", type: "success" },
  draining: { label: "排空中", type: "warning" },
  offline: { label: "离线", type: "danger" }
}

/** 角色 key 中文标签（05 §3.2 枚举；仅展示用） */
const ROLE_KEY_LABELS: Record<RoleKey, string> = {
  requirement_analyst: "需求分析",
  frontend_dev: "前端开发",
  backend_dev: "后端开发",
  code_reviewer: "代码审核",
  release_manager: "发版管理"
}

/** Agent 角色状态展示映射（05 §5.2 枚举） */
const ROLE_STATE_META: Record<string, StatusMeta> = {
  listening: { label: "监听中", type: "info" },
  analyzing: { label: "分析中", type: "primary" },
  waiting_confirmation: { label: "等待确认", type: "warning" },
  planning: { label: "规划中", type: "primary" },
  developing: { label: "开发中", type: "primary" },
  waiting_pr: { label: "等待 PR", type: "warning" },
  reviewing: { label: "审核中", type: "primary" },
  waiting_merge: { label: "等待合并", type: "warning" },
  releasing: { label: "发版中", type: "warning" },
  released: { label: "已发版", type: "success" },
  blocked: { label: "阻塞", type: "danger" },
  failed: { label: "失败", type: "danger" },
  finished: { label: "已完成", type: "success" }
}

/** 项目状态展示：未命中枚举时原样展示 */
function projectStatusMeta(status: string): StatusMeta {
  return PROJECT_STATUS_META[status] ?? { label: status || "未知", type: "info" }
}

/** 盒子状态展示：未命中枚举（如 mock 的 missing）时原样展示 */
function boxStateMeta(status: string): StatusMeta {
  return BOX_STATE_META[status] ?? { label: status || "未知", type: "info" }
}

/** 主机状态展示 */
function hostStatusMeta(status?: string): StatusMeta {
  return (status ? HOST_STATUS_META[status] : undefined) ?? { label: "未知", type: "info" }
}

/** Agent 角色状态展示 */
function roleStateMeta(state: string): StatusMeta {
  return ROLE_STATE_META[state] ?? { label: state || "未知", type: "info" }
}

/** 角色 key 展示：未命中枚举原样展示 */
function roleKeyLabel(role: string) {
  return (ROLE_KEY_LABELS as Record<string, string>)[role] ?? role
}

/** Issue / PR 编号展示（契约类型为 number|null，兼容已带 # 前缀的数据） */
function refText(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") {
    return "—"
  }
  const text = String(value)
  return text.startsWith("#") ? text : `#${text}`
}

// #endregion

// #region 项目状态与容器

const loading = ref(false)

/** 非静默加载失败标记：展示失败态与重试入口 */
const failed = ref(false)

/** 项目运行态详情 */
const detail = ref<PlatformProjectDetailItem | null>(null)

/** 全部盒子（从中匹配当前项目的盒子，契约项目详情未返回 box_id） */
const boxes = ref<BoxItem[]>([])

/** 主机列表（主机名、在线状态与迁移目标） */
const hosts = ref<HostItem[]>([])

/** 项目展示名 */
const projectName = computed(() => detail.value?.name || `项目 #${props.projectId}`)

/** 当前项目的盒子 */
const currentBox = computed<BoxItem | null>(() => boxes.value.find(item => item.project_id === props.projectId) ?? null)

/** 当前承载主机 */
const currentHost = computed<HostItem | null>(() => hosts.value.find(item => item.host_id === detail.value?.host_id) ?? null)

const projectStatus = computed(() => projectStatusMeta(detail.value?.status ?? ""))

const boxStatus = computed(() => boxStateMeta(detail.value?.box_status ?? ""))

const hostStatus = computed(() => hostStatusMeta(currentHost.value?.status))

/** 承载主机是否在线 */
const hostOnline = computed(() => currentHost.value?.status === "online")

/** 主机可用内存是否低于盒子需求 */
const memoryShort = computed(() => {
  if (!currentHost.value || !currentBox.value) {
    return false
  }
  // 运行中的盒子已占用内存，available_memory_mb 是扣除它之后的剩余值，天然小于申请值，不能据此判定资源不足
  if (currentBox.value.state === "running") {
    return false
  }
  return currentHost.value.available_memory_mb < currentBox.value.memory_mb
})

/** 盒子离线/不可用（无盒子、主机离线、项目离线或异常） */
const boxUnavailable = computed(() => {
  if (!detail.value) {
    return false
  }
  const status: string = detail.value.status
  return status === "offline" || status === "destroyed" || status === "failed" || !currentHost.value || !hostOnline.value || !currentBox.value
})

/** 离线/资源不足提示是否展示 */
const showBoxAlert = computed(() => boxUnavailable.value || memoryShort.value)

/** 离线/资源不足提示文案 */
const boxAlertText = computed(() => {
  if (memoryShort.value) {
    return "承载主机可用内存低于盒子需求，AI Box 可能无法正常工作，建议迁移到资源充足的主机。"
  }
  if (!currentHost.value) {
    return "未找到承载主机，AI Box 暂不可用。"
  }
  if (!hostOnline.value) {
    return "承载主机不在线，AI Box 已离线。"
  }
  if (!currentBox.value) {
    return "项目当前没有运行中的 AI Box。"
  }
  return "项目处于离线或异常状态，AI Box 暂不可用。"
})

/** 拉取项目状态 / 盒子 / 主机；silent 为 true 时静默刷新（失败保留旧数据） */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    const [projectDetail, boxList, hostList] = await Promise.all([
      getPlatformProjectApi(props.projectId),
      listPlatformBoxesApi(),
      listPlatformHostsApi()
    ])
    detail.value = projectDetail
    boxes.value = boxList
    hosts.value = hostList
    failed.value = false
  } catch {
    // 拦截器已自动弹错；非静默失败清空并展示重试，静默刷新失败保留旧数据
    if (!silent) {
      detail.value = null
      boxes.value = []
      hosts.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}

// #endregion

// #region 成员与权限

const membersLoading = ref(false)

/** 成员列表加载失败（无法判断身份，按只读展示） */
const membersFailed = ref(false)

const members = ref<ProjectMemberItem[]>([])

/** 当前用户在项目中的角色（不在成员列表则为 null） */
const myRole = computed(() => members.value.find(item => item.username === userStore.username)?.role ?? null)

/** 全局项目管理权限 */
const hasGlobalPermission = computed(() => checkPermission(["admin", "cd:manage"]))

/** 平台管理员：即使历史项目没有成员记录，也放行生命周期操作 */
const isPlatformAdmin = computed(() => userStore.roles.includes("admin"))

/** 是否可执行生命周期与迁移：需全局权限 +（平台管理员或已确认是项目成员）；无法判断时只读 */
const canOperate = computed(() =>
  hasGlobalPermission.value
  && !membersLoading.value
  && !membersFailed.value
  && (isPlatformAdmin.value || myRole.value !== null)
)

/** 拉取成员列表（仅用于判断权限，失败按只读处理，不阻断状态展示） */
async function loadMembers() {
  membersLoading.value = true
  try {
    members.value = await listProjectMembersApi(props.projectId)
    membersFailed.value = false
  } catch {
    // 拦截器已自动弹错；无法判断成员身份时按只读展示
    members.value = []
    membersFailed.value = true
  } finally {
    membersLoading.value = false
  }
}

// #endregion

// #region 生命周期操作

type LifecycleAction = "start" | "pause" | "destroy"

/** 生命周期确认文案 */
const LIFECYCLE_META: Record<LifecycleAction, { title: string, confirmText: string, success: string }> = {
  start: { title: "启动项目", confirmText: "启动", success: "已提交启动，AI Box 正在启动" },
  pause: { title: "暂停项目", confirmText: "暂停", success: "已提交暂停，AI Box 正在暂停" },
  destroy: { title: "销毁项目", confirmText: "销毁", success: "已提交销毁，AI Box 正在销毁" }
}

/** 正在执行的生命周期动作（用于按钮 loading 与互斥） */
const acting = ref<LifecycleAction | null>(null)

/** 生命周期按钮是否禁用（按当前项目状态判断） */
function lifecycleDisabled(action: LifecycleAction) {
  if (!detail.value || acting.value !== null) {
    return true
  }
  const status: string = detail.value.status
  if (action === "start") {
    return status === "running" || status === "creating"
  }
  if (action === "pause") {
    return status !== "running"
  }
  return status === "destroyed" || status === "destroying"
}

/** 二次确认后执行启动/暂停/销毁，成功静默刷新状态 */
async function runLifecycle(action: LifecycleAction) {
  const meta = LIFECYCLE_META[action]
  const description = action === "destroy"
    ? `确定销毁项目「${projectName.value}」？将删除工作区与凭证，且不可恢复。`
    : `确定${meta.title.replace("项目", "")}项目「${projectName.value}」？`
  try {
    await ElMessageBox.confirm(description, meta.title, {
      type: "warning",
      confirmButtonText: meta.confirmText,
      cancelButtonText: "取消"
    })
  } catch {
    // 用户取消二次确认，不做任何请求
    return
  }
  acting.value = action
  try {
    if (action === "start") {
      await startPlatformProjectApi(props.projectId)
    } else if (action === "pause") {
      await pausePlatformProjectApi(props.projectId)
    } else {
      await destroyPlatformProjectApi(props.projectId)
    }
    ElMessage.success(meta.success)
    await load(true)
  } catch {
    // 拦截器已自动弹错（如 409 状态冲突）；失败后仍要刷新，避免代次/状态残留
    await load(true)
  } finally {
    acting.value = null
  }
}

// #endregion

// #region 手动迁移

const migrateVisible = ref(false)

const migrateSubmitting = ref(false)

/** 目标主机 ID */
const targetHostId = ref("")

/** 可选目标主机：排除当前 host，仅在线 */
const migrateTargets = computed(() => hosts.value.filter(item => item.host_id !== detail.value?.host_id && item.status === "online"))

/** 打开迁移弹窗 */
function openMigrate() {
  if (!currentBox.value) {
    ElMessage.warning("当前项目没有可迁移的 AI Box")
    return
  }
  if (!migrateTargets.value.length) {
    ElMessage.warning("暂无可用的在线目标主机")
    return
  }
  targetHostId.value = ""
  migrateVisible.value = true
}

/** 确认迁移（二次确认后调迁移接口） */
async function submitMigrate() {
  const box = currentBox.value
  const target = migrateTargets.value.find(item => item.host_id === targetHostId.value)
  if (!box || !target) {
    ElMessage.warning("请选择目标主机")
    return
  }
  try {
    await ElMessageBox.confirm(
      `确定将 AI Box 迁移到「${target.host_name}」？迁移期间项目会短暂不可用。`,
      "迁移确认",
      { type: "warning", confirmButtonText: "迁移", cancelButtonText: "取消" }
    )
  } catch {
    // 用户取消二次确认，不做任何请求
    return
  }
  migrateSubmitting.value = true
  try {
    await migratePlatformBoxApi(box.box_id, { target_host_id: target.host_id })
    ElMessage.success("迁移已提交，AI Box 正在迁移中")
    migrateVisible.value = false
    await load(true)
  } catch {
    // 拦截器已自动弹错（如 409 状态冲突）；保留弹窗与选择，用户可重试
  } finally {
    migrateSubmitting.value = false
  }
}

// #endregion

// #region Agent 状态

const agentsLoading = ref(false)

/** 非静默加载失败标记：展示失败态与重试入口 */
const agentsFailed = ref(false)

const agentStates = ref<AgentStateItem[]>([])

/** 拉取 Agent 运行态；silent 为 true 时静默刷新（失败保留旧数据） */
async function loadAgentStates(silent = false) {
  if (!silent) {
    agentsLoading.value = true
    agentsFailed.value = false
  }
  try {
    agentStates.value = await listAgentStatesApi(props.projectId)
    agentsFailed.value = false
  } catch {
    // 拦截器已自动弹错；非静默失败清空并展示重试，静默刷新保留旧数据
    if (!silent) {
      agentStates.value = []
      agentsFailed.value = true
    }
  } finally {
    agentsLoading.value = false
  }
}

// #endregion

// #region 汇总刷新与项目切换

/** 刷新按钮：状态与 Agent 状态一并静默刷新 */
async function refreshAll() {
  await Promise.all([load(true), loadAgentStates(true)])
}

onMounted(() => {
  load()
  loadMembers()
  loadAgentStates()
})

// 同一组件实例在项目间切换时重新加载并清空上一项目数据
watch(() => props.projectId, () => {
  detail.value = null
  boxes.value = []
  hosts.value = []
  agentStates.value = []
  members.value = []
  migrateVisible.value = false
  load()
  loadMembers()
  loadAgentStates()
})

/** 跳转「部署（CD）」页签（由父级切换 el-tabs） */
function goDeploy() {
  emit("switchTab", "deploy")
}

// #endregion
</script>

<template>
  <div class="runtime-tab">
    <!-- 运行状态 -->
    <section class="tab-section">
      <div class="section-header">
        <span class="section-title">运行状态</span>
        <el-button size="small" :loading="loading" @click="refreshAll">
          刷新
        </el-button>
      </div>

      <el-skeleton v-if="loading && !detail" :rows="3" animated />
      <el-empty v-else-if="failed && !detail" description="运行状态加载失败，请稍后重试" :image-size="90">
        <el-button type="primary" @click="load()">
          重试
        </el-button>
      </el-empty>
      <template v-else-if="detail">
        <el-descriptions border :column="isMobile ? 1 : 3">
          <el-descriptions-item label="项目">
            {{ projectName }}
          </el-descriptions-item>
          <el-descriptions-item label="项目状态">
            <el-tag size="small" :type="projectStatus.type">
              {{ projectStatus.label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="盒子状态">
            <el-tag size="small" :type="boxStatus.type">
              {{ boxStatus.label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="代次（generation）">
            {{ detail.generation }}
          </el-descriptions-item>
          <el-descriptions-item label="承载主机">
            {{ currentHost ? currentHost.host_name : (detail.host_id || "未分配") }}
          </el-descriptions-item>
          <el-descriptions-item label="主机状态">
            <el-tag size="small" :type="hostStatus.type">
              {{ hostStatus.label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="主机 ID">
            {{ detail.host_id || "—" }}
          </el-descriptions-item>
        </el-descriptions>

        <el-alert
          v-if="showBoxAlert"
          class="box-alert"
          type="warning"
          :closable="false"
          show-icon
          :title="memoryShort ? 'AI Box 资源不足' : 'AI Box 离线'"
          :description="boxAlertText"
        />
      </template>
      <el-empty v-else description="暂无运行状态" :image-size="90" />
    </section>

    <!-- GitHub 授权与仓库绑定（#146） -->
    <section class="tab-section">
      <GitHubAuthCard :project-id="projectId" />
    </section>

    <!-- 生命周期操作：仅成员且有项目管理权限时展示 -->
    <section v-if="canOperate" class="tab-section">
      <div class="section-header">
        <span class="section-title">生命周期</span>
      </div>
      <div class="action-row">
        <el-button
          type="primary"
          :loading="acting === 'start'"
          :disabled="lifecycleDisabled('start')"
          @click="runLifecycle('start')"
        >
          启动
        </el-button>
        <el-button
          :loading="acting === 'pause'"
          :disabled="lifecycleDisabled('pause')"
          @click="runLifecycle('pause')"
        >
          暂停
        </el-button>
        <el-button
          type="danger"
          plain
          :loading="acting === 'destroy'"
          :disabled="lifecycleDisabled('destroy')"
          @click="runLifecycle('destroy')"
        >
          销毁
        </el-button>
        <el-button :disabled="!currentBox || acting !== null" @click="openMigrate">
          手动迁移
        </el-button>
      </div>
      <p class="action-hint">
        启动 / 暂停 / 销毁与迁移均需二次确认；迁移会更换 AI Box 承载主机，期间项目短暂不可用。
      </p>
    </section>

    <!-- 运行容器信息 -->
    <section class="tab-section">
      <div class="section-header">
        <span class="section-title">运行容器</span>
      </div>

      <el-descriptions v-if="currentBox" border :column="isMobile ? 1 : 3">
        <el-descriptions-item label="盒子 ID">
          {{ currentBox.box_id }}
        </el-descriptions-item>
        <el-descriptions-item label="盒子状态">
          <el-tag size="small" :type="boxStateMeta(currentBox.state).type">
            {{ boxStateMeta(currentBox.state).label }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="代次（generation）">
          {{ currentBox.generation }}
        </el-descriptions-item>
        <el-descriptions-item label="CPU">
          {{ currentBox.cpu_cores }} 核
        </el-descriptions-item>
        <el-descriptions-item label="内存">
          {{ currentBox.memory_mb }} MiB
        </el-descriptions-item>
        <el-descriptions-item label="最近心跳">
          {{ formatDateTime(currentBox.last_heartbeat_at) }}
        </el-descriptions-item>
      </el-descriptions>
      <el-empty v-else description="当前项目暂无运行容器（AI Box）" :image-size="90" />

      <div class="deploy-tip">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="容器部署、CD 钩子与部署日志在「部署（CD）」页签管理；SSH 终端不在本页提供。"
        />
        <el-button size="small" class="deploy-btn" @click="goDeploy">
          前往部署（CD）
        </el-button>
      </div>
    </section>

    <!-- Agent 运行状态 -->
    <section class="tab-section">
      <div class="section-header">
        <span class="section-title">Agent 状态</span>
        <el-button size="small" :loading="agentsLoading" @click="loadAgentStates()">
          刷新
        </el-button>
      </div>

      <!-- 桌面端：表格 -->
      <template v-if="!isMobile">
        <el-table v-if="agentsLoading || agentStates.length" v-loading="agentsLoading" :data="agentStates" border>
          <el-table-column label="角色" min-width="130">
            <template #default="{ row }">
              <el-tag size="small">
                {{ roleKeyLabel(row.role) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="130">
            <template #default="{ row }">
              <el-tag size="small" :type="roleStateMeta(row.state).type">
                {{ roleStateMeta(row.state).label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="Issue" width="100">
            <template #default="{ row }">
              {{ refText(row.issue) }}
            </template>
          </el-table-column>
          <el-table-column label="PR" width="100">
            <template #default="{ row }">
              {{ refText(row.pr) }}
            </template>
          </el-table-column>
          <el-table-column label="说明" min-width="220">
            <template #default="{ row }">
              <span class="agent-message">{{ row.message || "—" }}</span>
            </template>
          </el-table-column>
          <el-table-column label="更新时间" min-width="170">
            <template #default="{ row }">
              {{ formatDateTime(row.updated_at) }}
            </template>
          </el-table-column>
        </el-table>

        <el-empty v-else-if="agentsFailed" description="Agent 状态加载失败，请稍后重试">
          <el-button type="primary" @click="loadAgentStates()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else description="暂无 Agent 运行状态" />
      </template>

      <!-- 移动端：单列卡片 -->
      <template v-else>
        <template v-if="agentsLoading">
          <div v-for="n in 2" :key="n" class="mobile-card">
            <el-skeleton :rows="3" animated />
          </div>
        </template>
        <el-empty v-else-if="agentsFailed" description="Agent 状态加载失败，请稍后重试" :image-size="90">
          <el-button type="primary" @click="loadAgentStates()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else-if="!agentStates.length" description="暂无 Agent 运行状态" :image-size="90" />
        <template v-else>
          <div v-for="(item, index) in agentStates" :key="index" class="mobile-card">
            <div class="mobile-card-head">
              <span class="mobile-card-title">{{ roleKeyLabel(item.role) }}</span>
              <el-tag size="small" :type="roleStateMeta(item.state).type">
                {{ roleStateMeta(item.state).label }}
              </el-tag>
            </div>
            <div class="mobile-card-meta">
              <span>Issue：{{ refText(item.issue) }}</span>
              <span>PR：{{ refText(item.pr) }}</span>
            </div>
            <div class="mobile-message">
              {{ item.message || "—" }}
            </div>
            <div class="mobile-card-meta">
              <span>更新于 {{ formatDateTime(item.updated_at) }}</span>
            </div>
          </div>
        </template>
      </template>
    </section>

    <!-- 迁移弹窗 -->
    <el-dialog v-model="migrateVisible" title="手动迁移 AI Box" :width="isMobile ? '92%' : '480px'">
      <el-form label-position="top">
        <el-form-item label="目标主机" required>
          <el-select v-model="targetHostId" placeholder="请选择在线目标主机" class="target-select">
            <el-option
              v-for="item in migrateTargets"
              :key="item.host_id"
              :label="`${item.host_name}（可用内存 ${item.available_memory_mb} MiB）`"
              :value="item.host_id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="迁移期间 AI Box 会短暂不可用；仅可选择除当前主机外的在线主机。"
      />
      <template #footer>
        <el-button :disabled="migrateSubmitting" @click="migrateVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="migrateSubmitting" :disabled="!targetHostId" @click="submitMigrate">
          确认迁移
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.runtime-tab {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.tab-section {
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
.box-alert {
  margin-top: 12px;
}
.action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.action-hint {
  margin: 10px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.deploy-tip {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.deploy-tip :deep(.el-alert) {
  flex: 1;
  min-width: 0;
}
.agent-message {
  word-break: break-word;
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
}
.mobile-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.mobile-message {
  margin-top: 8px;
  color: var(--el-text-color-regular);
  font-size: 13px;
  word-break: break-word;
}
.target-select {
  width: 100%;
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
  .action-row {
    flex-direction: column;
  }
  .action-row .el-button {
    width: 100%;
    min-height: 44px;
    margin-left: 0;
  }
  .deploy-tip {
    flex-direction: column;
    align-items: stretch;
  }
  .deploy-btn {
    width: 100%;
    min-height: 44px;
  }
}
</style>
