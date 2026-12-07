<script lang="ts" setup>
import type { ApplicationStatus, MemberRole, ProjectApplicationItem, ProjectMemberItem } from "@@/apis/platform/type"
import {
  applyProjectMembershipApi,
  approveProjectApplicationApi,
  listProjectApplicationsApi,
  listProjectMembersApi,
  rejectProjectApplicationApi,
  removeProjectMemberApi,
  updateProjectMemberRoleApi
} from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"
import { useUserStore } from "@/pinia/stores/user"

/**
 * 项目详情页签：成员与申请（#101）
 * - 数据：GET /v1/platform/projects/{project_id}/members 与 applications；组件内自取，不依赖父组件传成员
 * - 成员列表：用户名 / 角色（owner/admin/developer/reviewer/viewer）/ 加入时间
 * - 申请表单：填写理由 → POST applications；成功后提示并刷新申请区（重复申请/已是成员由后端 409 提示）
 * - 审批区：仅当前用户在成员列表中为 owner/admin 时可见，可按状态筛选；批准可指定角色（默认 viewer），拒绝直接提交
 * - 错误提示由拦截器统一弹出；页面 catch 只维护 loading/空态/失败重试，不静默吞错
 * - 移动端（isMobile）：成员与申请列表转单列卡片，按钮 ≥44px
 */
const props = defineProps<{ projectId: number }>()

const userStore = useUserStore()

const { isMobile } = useDevice()

/** 角色展示信息（契约角色枚举，tag 类型仅用于区分视觉层级） */
const ROLE_META: Record<MemberRole, { text: string, type: "primary" | "success" | "info" | "warning" | "danger" }> = {
  owner: { text: "所有者", type: "danger" },
  admin: { text: "管理员", type: "warning" },
  developer: { text: "开发者", type: "primary" },
  reviewer: { text: "审核者", type: "success" },
  viewer: { text: "只读成员", type: "info" }
}

/** 申请状态展示信息（契约枚举 pending/approved/rejected） */
const STATUS_META: Record<ApplicationStatus, { text: string, type: "success" | "warning" | "danger" }> = {
  pending: { text: "待审", type: "warning" },
  approved: { text: "已通过", type: "success" },
  rejected: { text: "已拒绝", type: "danger" }
}

/** 批准时可授予的角色（owner/admin 不在此处发放） */
const APPROVE_ROLE_OPTIONS: MemberRole[] = ["viewer", "developer", "reviewer"]

/** 成员改角色可选范围（与契约 5.1.4 一致） */
const MEMBER_ROLE_OPTIONS: MemberRole[] = ["owner", "admin", "developer", "reviewer", "viewer"]

/** 申请列表筛选值：空字符串表示全部 */
type StatusFilter = ApplicationStatus | ""

const STATUS_FILTERS: { value: StatusFilter, label: string }[] = [
  { value: "pending", label: "待审" },
  { value: "approved", label: "已通过" },
  { value: "rejected", label: "已拒绝" },
  { value: "", label: "全部" }
]

// #region 成员列表

const membersLoading = ref(false)

/** 非静默加载失败标记：展示失败态与重试入口 */
const membersFailed = ref(false)

const members = ref<ProjectMemberItem[]>([])

/** 当前登录用户在项目中的角色（不在成员列表则为 null） */
const myRole = computed<MemberRole | null>(() => {
  if (!userStore.username) {
    return null
  }
  return members.value.find(item => item.username === userStore.username)?.role ?? null
})

/** 平台管理员：即使历史项目没有成员记录，也放行审批与成员管理 */
const isPlatformAdmin = computed(() => userStore.roles.includes("admin"))

/** 是否已是项目成员 */
const isMember = computed(() => myRole.value !== null)

/** 是否为项目 owner/admin，或平台管理员（决定审批区与成员操作可见性） */
const isManager = computed(() => isPlatformAdmin.value || myRole.value === "owner" || myRole.value === "admin")

/** 平台管理员不显示「申请加入」表单；普通非成员才显示 */
const canApply = computed(() => !isPlatformAdmin.value && !isMember.value)

/** 当前用户角色文案（模板展示用，非成员时为空串） */
const myRoleText = computed(() => (myRole.value ? ROLE_META[myRole.value].text : ""))

/** 当前用户身份文案（平台管理员优先，模板展示用） */
const identityText = computed(() => (isPlatformAdmin.value ? "平台管理员" : myRoleText.value))

/** 拉取成员列表；成功后按身份决定是否拉取申请列表（静默刷新失败保留旧数据） */
async function loadMembers(silent = false) {
  if (!silent) {
    membersLoading.value = true
    membersFailed.value = false
  }
  try {
    members.value = await listProjectMembersApi(props.projectId)
    membersFailed.value = false
    syncEditRoles()
  } catch {
    // 拦截器已自动弹错；非静默失败清空成员并展示重试，静默刷新失败保留旧数据
    if (!silent) {
      members.value = []
      membersFailed.value = true
      applications.value = []
    }
    return
  } finally {
    membersLoading.value = false
  }
  if (isManager.value) {
    loadApplications()
  } else {
    applications.value = []
  }
}

// #endregion

// #region 成员角色编辑与移除

/** 每行待提交角色（默认当前角色） */
const editRoles = ref<Record<number, MemberRole>>({})

/** 正在处理的成员用户 ID（同一时间只允许一个成员写操作） */
const memberProcessing = ref<number | null>(null)

/** 拉取成员后同步每行角色选择，避免沿用旧项目/旧角色的草稿 */
function syncEditRoles() {
  const next: Record<number, MemberRole> = {}
  for (const item of members.value) {
    next[item.user_id] = editRoles.value[item.user_id] ?? item.role
  }
  editRoles.value = next
}

/** 保存成员角色（后端保护最后一个 owner，409 由拦截器提示中文） */
async function saveMemberRole(member: ProjectMemberItem) {
  const role = editRoles.value[member.user_id] ?? member.role
  if (role === member.role) {
    ElMessage.info("角色未变化")
    return
  }
  memberProcessing.value = member.user_id
  try {
    await updateProjectMemberRoleApi(props.projectId, member.user_id, { role })
    ElMessage.success(`已将 ${member.username} 的角色改为${ROLE_META[role].text}`)
    await loadMembers(true)
    syncEditRoles()
  } catch {
    // 拦截器已自动弹错（如 409 最后一个 owner 不能降级）
  } finally {
    memberProcessing.value = null
  }
}

/** 移除成员：二次确认后调用删除接口，最后一个 owner 由后端 409 拒绝 */
async function removeMember(member: ProjectMemberItem) {
  try {
    await ElMessageBox.confirm(
      `确定将「${member.username}」移出项目？移除后该用户将无法访问项目数据。`,
      "移除成员",
      { type: "warning", confirmButtonText: "移除", cancelButtonText: "取消" }
    )
  } catch {
    return
  }
  memberProcessing.value = member.user_id
  try {
    await removeProjectMemberApi(props.projectId, member.user_id)
    ElMessage.success(`已移除成员 ${member.username}`)
    await loadMembers(true)
    syncEditRoles()
  } catch {
    // 拦截器已自动弹错（如 409 最后一个 owner 不能移除）
  } finally {
    memberProcessing.value = null
  }
}

// #region 加入申请表单

const applyReason = ref("")

const applying = ref(false)

/** 本次会话内申请成功提示（接口不返回当前用户的申请列表，仅本地记录） */
const appliedTip = ref(false)

/** 提交加入项目申请；理由必填，重复申请/已是成员由后端 409 提示 */
async function submitApply() {
  const reason = applyReason.value.trim()
  if (!reason) {
    return
  }
  applying.value = true
  try {
    await applyProjectMembershipApi(props.projectId, { reason })
    ElMessage.success("申请已提交，等待 owner/admin 审批")
    applyReason.value = ""
    appliedTip.value = true
    // 已是管理员时同步刷新申请区，便于立即处理本次申请
    if (isManager.value) {
      loadApplications(true)
    }
  } catch {
    // 拦截器已自动弹错（如 409 重复申请/已是成员）；保留理由输入，用户可修改后重试
  } finally {
    applying.value = false
  }
}

// #endregion

// #region 待审申请与审批

const applicationsLoading = ref(false)

const applicationsFailed = ref(false)

const applications = ref<ProjectApplicationItem[]>([])

const statusFilter = ref<StatusFilter>("pending")

/** 每行批准时选择的角色，默认 viewer */
const approveRoles = ref<Record<number, MemberRole>>({})

/** 正在处理的申请与动作（同一时间只允许一个审批请求） */
const processing = ref<{ id: number, action: "approve" | "reject" } | null>(null)

/** 拉取申请列表（按当前筛选状态）；仅 owner/admin 调用 */
async function loadApplications(silent = false) {
  if (!isManager.value) {
    return
  }
  if (!silent) {
    applicationsLoading.value = true
    applicationsFailed.value = false
  }
  try {
    const status = statusFilter.value
    applications.value = await listProjectApplicationsApi(props.projectId, status ? { status } : undefined)
    applications.value.forEach((item) => {
      if (!approveRoles.value[item.application_id]) {
        approveRoles.value[item.application_id] = "viewer"
      }
    })
    applicationsFailed.value = false
  } catch {
    // 拦截器已自动弹错；非静默失败清空列表并展示重试，静默刷新失败保留旧数据
    if (!silent) {
      applications.value = []
      applicationsFailed.value = true
    }
  } finally {
    applicationsLoading.value = false
  }
}

/** 批准申请（角色取本行选择值，默认 viewer） */
async function approveApplication(item: ProjectApplicationItem) {
  const role = approveRoles.value[item.application_id] ?? "viewer"
  processing.value = { id: item.application_id, action: "approve" }
  try {
    await approveProjectApplicationApi(props.projectId, item.application_id, { role })
    ElMessage.success(`已通过 ${item.username} 的申请`)
    // 成员与申请列表一并刷新（批准后新增成员）
    await loadMembers(true)
  } catch {
    // 拦截器已自动弹错（如 409 已处理）；保留列表，用户可重试
  } finally {
    processing.value = null
  }
}

/** 拒绝申请 */
async function rejectApplication(item: ProjectApplicationItem) {
  processing.value = { id: item.application_id, action: "reject" }
  try {
    await rejectProjectApplicationApi(props.projectId, item.application_id)
    ElMessage.success(`已拒绝 ${item.username} 的申请`)
    await loadApplications(true)
  } catch {
    // 拦截器已自动弹错（如 409 已处理）；保留列表，用户可重试
  } finally {
    processing.value = null
  }
}

/** 当前行是否正在执行指定动作（用于按钮 loading 与互斥禁用） */
function isProcessing(id: number, action: "approve" | "reject") {
  return processing.value?.id === id && processing.value.action === action
}

/** 申请列表空态文案（跟随筛选状态） */
const applicationsEmptyText = computed(() => {
  if (statusFilter.value === "pending") {
    return "暂无待审申请"
  }
  if (statusFilter.value === "") {
    return "暂无申请记录"
  }
  return "该状态下暂无申请"
})

// #endregion

// #region 项目切换

// 同一组件在项目间切换时重新加载，并重置筛选与本地提示
watch(() => props.projectId, () => {
  statusFilter.value = "pending"
  appliedTip.value = false
  approveRoles.value = {}
  editRoles.value = {}
  memberProcessing.value = null
  loadMembers()
})

onMounted(() => loadMembers())

// #endregion
</script>

<template>
  <div class="members-tab">
    <!-- 成员列表 -->
    <section class="tab-section">
      <div class="section-header">
        <span class="section-title">项目成员</span>
        <el-button size="small" :loading="membersLoading" @click="loadMembers()">
          刷新
        </el-button>
      </div>

      <!-- 桌面端：表格 -->
      <template v-if="!isMobile">
        <el-table v-if="membersLoading || members.length" v-loading="membersLoading" :data="members" border>
          <el-table-column label="用户名" min-width="180">
            <template #default="{ row }">
              <span class="member-name">{{ row.username }}</span>
              <el-tag v-if="row.username === userStore.username" size="small" type="info" class="self-tag">
                我
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="角色" width="180">
            <template #default="{ row }">
              <el-tag size="small" :type="ROLE_META[(row as ProjectMemberItem).role].type">
                {{ ROLE_META[(row as ProjectMemberItem).role].text }}
              </el-tag>
              <span class="role-code">{{ row.role }}</span>
            </template>
          </el-table-column>
          <el-table-column label="加入时间" min-width="170">
            <template #default="{ row }">
              {{ formatDateTime(row.joined_at) }}
            </template>
          </el-table-column>
          <el-table-column v-if="isManager" label="操作" width="250" fixed="right">
            <template #default="{ row }">
              <div class="member-ops">
                <el-select
                  :model-value="editRoles[(row as ProjectMemberItem).user_id]"
                  size="small"
                  class="member-role-select"
                  :disabled="memberProcessing !== null"
                  @update:model-value="value => editRoles[(row as ProjectMemberItem).user_id] = value as MemberRole"
                >
                  <el-option
                    v-for="role in MEMBER_ROLE_OPTIONS"
                    :key="role"
                    :label="ROLE_META[role].text"
                    :value="role"
                  />
                </el-select>
                <el-button
                  size="small"
                  type="primary"
                  :loading="memberProcessing === (row as ProjectMemberItem).user_id"
                  :disabled="memberProcessing !== null && memberProcessing !== (row as ProjectMemberItem).user_id"
                  @click="saveMemberRole(row as ProjectMemberItem)"
                >
                  保存
                </el-button>
                <el-button
                  size="small"
                  type="danger"
                  plain
                  :disabled="memberProcessing !== null"
                  @click="removeMember(row as ProjectMemberItem)"
                >
                  移除
                </el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>

        <el-empty v-else-if="membersFailed" description="成员加载失败，请稍后重试">
          <el-button type="primary" @click="loadMembers()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else description="暂无成员" />
      </template>

      <!-- 移动端：单列卡片 -->
      <template v-else>
        <template v-if="membersLoading">
          <div v-for="n in 2" :key="n" class="mobile-card">
            <el-skeleton :rows="3" animated />
          </div>
        </template>
        <el-empty v-else-if="membersFailed" description="成员加载失败，请稍后重试" :image-size="90">
          <el-button type="primary" @click="loadMembers()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else-if="!members.length" description="暂无成员" :image-size="90" />
        <template v-else>
          <div v-for="item in members" :key="item.user_id" class="mobile-card">
            <div class="mobile-card-head">
              <span class="mobile-card-title">{{ item.username }}</span>
              <el-tag size="small" :type="ROLE_META[item.role].type">
                {{ ROLE_META[item.role].text }}
              </el-tag>
            </div>
            <div class="mobile-card-meta">
              <span class="role-code">{{ item.role }}</span>
              <span>加入于 {{ formatDateTime(item.joined_at) }}</span>
            </div>
            <div v-if="isManager" class="member-ops mobile">
              <el-select
                :model-value="editRoles[item.user_id]"
                size="small"
                class="member-role-select"
                :disabled="memberProcessing !== null"
                @update:model-value="value => editRoles[item.user_id] = value as MemberRole"
              >
                <el-option
                  v-for="role in MEMBER_ROLE_OPTIONS"
                  :key="role"
                  :label="ROLE_META[role].text"
                  :value="role"
                />
              </el-select>
              <el-button
                class="member-op-btn"
                type="primary"
                :loading="memberProcessing === item.user_id"
                :disabled="memberProcessing !== null && memberProcessing !== item.user_id"
                @click="saveMemberRole(item)"
              >
                保存
              </el-button>
              <el-button
                class="member-op-btn"
                type="danger"
                plain
                :disabled="memberProcessing !== null"
                @click="removeMember(item)"
              >
                移除
              </el-button>
            </div>
          </div>
        </template>
      </template>
    </section>

    <!-- 申请加入 -->
    <section class="tab-section">
      <div class="section-header">
        <span class="section-title">申请加入</span>
      </div>

      <el-alert
        v-if="isPlatformAdmin"
        type="success"
        :closable="false"
        show-icon
        title="平台管理员：可管理本项目成员与审批加入申请。"
        class="section-alert"
      />
      <el-alert
        v-if="isMember"
        type="info"
        :closable="false"
        show-icon
        :title="`你已是项目成员（${identityText}），如需调整角色请联系 owner/admin。`"
        class="section-alert"
      />
      <el-alert
        v-if="appliedTip"
        type="success"
        :closable="false"
        show-icon
        title="申请已提交，等待 owner/admin 审批。"
        class="section-alert"
      />

      <el-form v-if="canApply" :label-position="isMobile ? 'top' : 'right'" label-width="90px" class="apply-form">
        <el-form-item label="申请理由" required>
          <el-input
            v-model="applyReason"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="请说明希望加入本项目的原因与可承担的工作"
          />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="applying" :disabled="!applyReason.trim()" @click="submitApply">
            提交申请
          </el-button>
        </el-form-item>
      </el-form>
    </section>

    <!-- 审批区：仅项目 owner/admin 可见；非 owner/admin 展示无权限说明 -->
    <section v-if="isManager" class="tab-section">
      <div class="section-header">
        <span class="section-title">加入申请</span>
        <div class="section-actions">
          <el-radio-group v-model="statusFilter" size="small" @change="loadApplications()">
            <el-radio-button v-for="item in STATUS_FILTERS" :key="item.value" :value="item.value">
              {{ item.label }}
            </el-radio-button>
          </el-radio-group>
          <el-button size="small" :loading="applicationsLoading" @click="loadApplications()">
            刷新
          </el-button>
        </div>
      </div>

      <!-- 桌面端：表格 -->
      <template v-if="!isMobile">
        <el-table
          v-if="applicationsLoading || applications.length"
          v-loading="applicationsLoading"
          :data="applications"
          border
        >
          <el-table-column prop="username" label="申请人" min-width="130" />
          <el-table-column label="理由" min-width="220">
            <template #default="{ row }">
              <span class="reason-text">{{ row.reason || "—" }}</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="STATUS_META[(row as ProjectApplicationItem).status].type">
                {{ STATUS_META[(row as ProjectApplicationItem).status].text }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="申请时间" min-width="170">
            <template #default="{ row }">
              {{ formatDateTime(row.created_at) }}
            </template>
          </el-table-column>
          <el-table-column label="操作" width="300" fixed="right">
            <template #default="{ row }">
              <template v-if="row.status === 'pending'">
                <el-select
                  v-model="approveRoles[row.application_id]"
                  size="small"
                  class="role-select"
                  :disabled="processing !== null"
                >
                  <el-option
                    v-for="role in APPROVE_ROLE_OPTIONS"
                    :key="role"
                    :label="ROLE_META[role].text"
                    :value="role"
                  />
                </el-select>
                <el-button
                  size="small"
                  type="primary"
                  :loading="isProcessing(row.application_id, 'approve')"
                  :disabled="processing !== null && !isProcessing(row.application_id, 'approve')"
                  @click="approveApplication(row as ProjectApplicationItem)"
                >
                  批准
                </el-button>
                <el-button
                  size="small"
                  type="danger"
                  :loading="isProcessing(row.application_id, 'reject')"
                  :disabled="processing !== null && !isProcessing(row.application_id, 'reject')"
                  @click="rejectApplication(row as ProjectApplicationItem)"
                >
                  拒绝
                </el-button>
              </template>
              <span v-else class="handled-text">已处理</span>
            </template>
          </el-table-column>
        </el-table>

        <el-empty v-else-if="applicationsFailed" description="申请加载失败，请稍后重试">
          <el-button type="primary" @click="loadApplications()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else :description="applicationsEmptyText" />
      </template>

      <!-- 移动端：单列卡片 -->
      <template v-else>
        <template v-if="applicationsLoading">
          <div v-for="n in 2" :key="n" class="mobile-card">
            <el-skeleton :rows="3" animated />
          </div>
        </template>
        <el-empty v-else-if="applicationsFailed" description="申请加载失败，请稍后重试" :image-size="90">
          <el-button type="primary" @click="loadApplications()">
            重试
          </el-button>
        </el-empty>
        <el-empty v-else-if="!applications.length" :description="applicationsEmptyText" :image-size="90" />
        <template v-else>
          <div v-for="item in applications" :key="item.application_id" class="mobile-card">
            <div class="mobile-card-head">
              <span class="mobile-card-title">{{ item.username }}</span>
              <el-tag size="small" :type="STATUS_META[item.status].type">
                {{ STATUS_META[item.status].text }}
              </el-tag>
            </div>
            <div class="mobile-reason">
              {{ item.reason || "—" }}
            </div>
            <div class="mobile-card-meta">
              <span>申请于 {{ formatDateTime(item.created_at) }}</span>
            </div>
            <div v-if="item.status === 'pending'" class="mobile-card-actions">
              <el-select
                v-model="approveRoles[item.application_id]"
                size="small"
                class="role-select"
                :disabled="processing !== null"
              >
                <el-option
                  v-for="role in APPROVE_ROLE_OPTIONS"
                  :key="role"
                  :label="ROLE_META[role].text"
                  :value="role"
                />
              </el-select>
              <el-button
                class="mobile-card-btn"
                type="primary"
                :loading="isProcessing(item.application_id, 'approve')"
                :disabled="processing !== null && !isProcessing(item.application_id, 'approve')"
                @click="approveApplication(item)"
              >
                批准
              </el-button>
              <el-button
                class="mobile-card-btn"
                type="danger"
                plain
                :loading="isProcessing(item.application_id, 'reject')"
                :disabled="processing !== null && !isProcessing(item.application_id, 'reject')"
                @click="rejectApplication(item)"
              >
                拒绝
              </el-button>
            </div>
          </div>
        </template>
      </template>
    </section>

    <el-alert
      v-else-if="!membersLoading && !membersFailed"
      type="info"
      :closable="false"
      show-icon
      title="仅项目 owner/admin 可查看与审批加入申请。"
    />
  </div>
</template>

<style lang="scss" scoped>
.members-tab {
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
.section-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.section-alert {
  margin-bottom: 12px;
}
.member-name {
  font-weight: 500;
}
.self-tag {
  margin-left: 8px;
}
.role-code {
  margin-left: 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.reason-text {
  word-break: break-word;
}
.role-select {
  width: 110px;
  margin-right: 8px;
}
.member-ops {
  display: flex;
  align-items: center;
  gap: 6px;
}
.member-role-select {
  width: 100px;
}
.member-ops.mobile {
  margin-top: 10px;
}
.member-ops.mobile .member-role-select {
  flex: 1;
  width: auto;
}
.member-op-btn {
  flex: 1;
  min-height: 44px;
  margin: 0;
}
.handled-text {
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.apply-form {
  max-width: 640px;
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
  word-break: break-all;
}
.mobile-reason {
  margin: 8px 0;
  color: var(--el-text-color-regular);
  font-size: 13px;
  word-break: break-word;
}
.mobile-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.mobile-card-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.mobile-card-btn {
  flex: 1;
  min-height: 44px;
}

@media (max-width: 991px) {
  .section-header {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .section-actions {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .section-actions :deep(.el-radio-group) {
    display: flex;
    flex-wrap: wrap;
  }
  .apply-form {
    max-width: none;
  }
}
</style>
