<script lang="ts" setup>
import type { RoleItem } from "@@/apis/roles/type"
import type { UpdateUserRequestData, UserItem } from "@@/apis/system/type"
import type { MobileCardAction, MobileCardField, MobileCardItem, MobileCardStatusMap } from "@@/components/MobileCardList/type"
import type { FormInstance, FormRules } from "element-plus"
import { rolesApi } from "@@/apis/roles"
import { createUserApi, updateUserApi, updateUserPasswordApi, updateUserRolesApi, usersApi } from "@@/apis/system"
import MobileCardList from "@@/components/MobileCardList/index.vue"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"
import { ArrowDown } from "@element-plus/icons-vue"

/**
 * 用户管理（系统管理 → 用户）
 * - 入口：/system/user-mgmt（要求 config 权限）；数据来自 GET /users 全量列表，角色下拉复用 GET /roles
 * - 能力：新增用户、编辑基本信息与启停、行内启停、重置密码、分配角色
 * - 桌面端（>=992px）：保持既有表格与行内操作按钮，交互不变
 * - 移动端（isMobile）：
 *   - 表格改为 MobileCardList 单列卡片（主信息：显示名/用户名 + 状态徽标，附加：用户名/角色/创建时间）
 *   - 操作「编辑 / 重置密码」直出，其余（分配角色、启用/停用）收进「更多」
 *   - 搜索与状态筛选收进可折叠面板，分页改用组件内置的简化分页（全量数据前端筛选与分页）
 *   - 新增 / 编辑 / 重置密码 / 分配角色弹窗全屏，标签置顶、字段全宽、按钮 ≥44px
 */
const loading = ref(false)

const list = ref<UserItem[]>([])

/** 非静默加载失败标记：移动端由 MobileCardList 展示失败态与重试入口 */
const failed = ref(false)

// 刷新列表；silent 为 true 时用于操作成功后的静默重拉（不显示 loading，失败时保留旧数据）
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    list.value = await usersApi()
  } catch {
    // 拦截器已自动弹错；非静默加载失败时列表置空，静默刷新失败保留旧数据
    if (!silent) {
      list.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}

// 角色下拉选项（新增用户 / 分配角色共用，来自 rolesApi）
const rolesLoading = ref(false)

const roleOptions = ref<RoleItem[]>([])

async function loadRoles() {
  rolesLoading.value = true
  try {
    roleOptions.value = await rolesApi()
  } catch {
    // 拦截器已自动弹错；选项加载失败时下拉为空
    roleOptions.value = []
  } finally {
    rolesLoading.value = false
  }
}

// 对话框与提交状态
const createUserVisible = ref(false)

const editUserVisible = ref(false)

const resetPwdVisible = ref(false)

const assignRolesVisible = ref(false)

const submitting = ref(false)

// 当前操作行的用户 ID（编辑 / 重置密码 / 分配角色共用）
const editingUserId = ref<number | null>(null)

const editingUsername = ref("")

// 新增用户
const createFormRef = ref<FormInstance>()

const createForm = reactive({
  username: "",
  password: "",
  display_name: "",
  email: "",
  roles: [] as string[]
})

const createFormRules: FormRules = {
  username: [
    { required: true, message: "请输入用户名", trigger: "blur" },
    { min: 3, max: 64, message: "用户名长度需在 3~64 个字符之间", trigger: "blur" }
  ],
  password: [
    { required: true, message: "请输入密码", trigger: "blur" },
    { min: 6, message: "密码至少 6 位", trigger: "blur" }
  ]
}

function openCreateDialog() {
  createForm.username = ""
  createForm.password = ""
  createForm.display_name = ""
  createForm.email = ""
  createForm.roles = []
  createUserVisible.value = true
  loadRoles()
}

async function submitCreate() {
  const valid = await createFormRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  submitting.value = true
  try {
    await createUserApi({
      username: createForm.username.trim(),
      password: createForm.password,
      display_name: createForm.display_name.trim() || undefined,
      email: createForm.email.trim() || undefined,
      roles: createForm.roles
    })
    ElMessage.success("新增用户成功")
    createUserVisible.value = false
    await load(true)
  } catch {
    // 拦截器已自动弹错；保留对话框与已填内容，列表不刷新
  } finally {
    submitting.value = false
  }
}

// 编辑基本信息与启停（GET /users 不返回 email，故邮箱无法回填、留空则不提交该字段）
const editForm = reactive({
  display_name: "",
  email: "",
  status: 1
})

function openEditDialog(row: UserItem) {
  editingUserId.value = row.id
  editingUsername.value = row.username
  editForm.display_name = String(row.display_name ?? "")
  editForm.email = ""
  editForm.status = Number(row.status) === 1 ? 1 : 0
  editUserVisible.value = true
}

async function submitEdit() {
  if (editingUserId.value == null) {
    return
  }
  const data: UpdateUserRequestData = {
    display_name: editForm.display_name.trim(),
    status: editForm.status
  }
  const email = editForm.email.trim()
  // 邮箱留空时省略该字段，避免把他人邮箱覆盖为空
  if (email) {
    data.email = email
  }
  submitting.value = true
  try {
    await updateUserApi(editingUserId.value, data)
    ElMessage.success("保存成功")
    editUserVisible.value = false
    await load(true)
  } catch {
    // 拦截器已自动弹错（如不能停用自己）；保留对话框与已填内容
  } finally {
    submitting.value = false
  }
}

// 行内快捷启停（保护规则：不能停用自己由后端 400 兜底）
const togglingId = ref<number | null>(null)

async function toggleStatus(row: UserItem) {
  if (togglingId.value !== null) {
    return
  }
  togglingId.value = row.id
  try {
    await updateUserApi(row.id, { status: Number(row.status) === 1 ? 0 : 1 })
    await load(true)
  } catch {
    // 拦截器已自动弹错；该行状态保持不变
  } finally {
    togglingId.value = null
  }
}

// 重置密码
const resetPwdFormRef = ref<FormInstance>()

const resetPwdForm = reactive({
  new_password: ""
})

const resetPwdFormRules: FormRules = {
  new_password: [
    { required: true, message: "请输入新密码", trigger: "blur" },
    { min: 6, message: "新密码至少 6 位", trigger: "blur" }
  ]
}

function openResetPwdDialog(row: UserItem) {
  editingUserId.value = row.id
  editingUsername.value = row.username
  resetPwdForm.new_password = ""
  resetPwdVisible.value = true
}

async function submitResetPwd() {
  const valid = await resetPwdFormRef.value?.validate().catch(() => false)
  if (!valid || editingUserId.value == null) {
    return
  }
  submitting.value = true
  try {
    await updateUserPasswordApi(editingUserId.value, { new_password: resetPwdForm.new_password })
    ElMessage.success("密码重置成功")
    resetPwdVisible.value = false
    await load(true)
  } catch {
    // 拦截器已自动弹错；输入状态保留
  } finally {
    submitting.value = false
  }
}

// 分配角色（可空数组表示清空该用户角色）
const assignForm = reactive({
  roles: [] as string[]
})

function openAssignRolesDialog(row: UserItem) {
  editingUserId.value = row.id
  editingUsername.value = row.username
  assignForm.roles = row.roles ? String(row.roles).split(",") : []
  assignRolesVisible.value = true
  loadRoles()
}

async function submitAssignRoles() {
  if (editingUserId.value == null) {
    return
  }
  submitting.value = true
  try {
    await updateUserRolesApi(editingUserId.value, { roles: assignForm.roles })
    ElMessage.success("角色分配成功")
    assignRolesVisible.value = false
    await load(true)
  } catch {
    // 拦截器已自动弹错（如角色不存在）；保留对话框与已选内容
  } finally {
    submitting.value = false
  }
}

// #region 移动端：设备判定、筛选、分页与卡片配置
const { isMobile } = useDevice()

/** 折叠筛选面板是否展开（默认收起，首屏以列表为主） */
const filtersOpen = ref(false)

/** 关键字：匹配用户名 / 显示名 / 角色 */
const keyword = ref("")

/** 状态筛选：all 全部 / "1" 启用 / "0" 停用 */
const statusFilter = ref<"all" | "1" | "0">("all")

/** 移动端分页（GET /users 返回全量数据，故在前端筛选后分页） */
const mobilePage = ref(1)

const mobilePageSize = 10

// 权限与桌面端 v-permission 一致：无权限的操作不下发到卡片
const canUpdate = computed(() => checkPermission(["user:update"]))

const canResetPassword = computed(() => checkPermission(["user:reset_password"]))

const canAssignRoles = computed(() => checkPermission(["user:assign_roles"]))

/** GROUP_CONCAT 的角色串（"admin,viewer"）转展示文案，无角色时给出明确提示 */
function rolesText(row: UserItem) {
  return row.roles ? String(row.roles).split(",").join("、") : "无角色"
}

/** 按关键字与状态过滤后的行数据；关键字为空且状态为全部时即为全量列表 */
const filteredUsers = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return list.value.filter((user) => {
    if (statusFilter.value !== "all" && String(user.status) !== statusFilter.value) {
      return false
    }
    if (!kw) {
      return true
    }
    const haystack = [user.username, user.display_name, user.roles ?? ""].map(text => String(text ?? "").toLowerCase())
    return haystack.some(text => text.includes(kw))
  })
})

const mobileTotal = computed(() => filteredUsers.value.length)

/** 当前页切片：MobileCardList 只负责展示，切片在本页完成 */
const mobileItems = computed(() => {
  const start = (mobilePage.value - 1) * mobilePageSize
  return filteredUsers.value.slice(start, start + mobilePageSize) as unknown as MobileCardItem[]
})

/** 状态徽标：文案与配色同表格 el-tag（1 启用 / 0 停用） */
const mobileStatusMap: MobileCardStatusMap = {
  1: { text: "启用", type: "success" },
  0: { text: "停用", type: "danger" }
}

/** 主信息取显示名，缺省回退用户名，避免卡片标题为空 */
function mobileTitle(item: MobileCardItem) {
  const user = item as unknown as UserItem
  return user.display_name || user.username
}

/** 卡片附加字段：用户名 / 角色 / 创建时间（复用列表返回字段，不新增接口字段） */
const mobileFields: MobileCardField[] = [
  { label: "用户名", getter: item => (item as unknown as UserItem).username },
  { label: "角色", getter: item => rolesText(item as unknown as UserItem) },
  { label: "创建时间", key: "created_at" }
]

/** 卡片操作：前 2 个直出（编辑 / 重置密码），其余进「更多」（分配角色 / 启用停用） */
const mobileActions = computed<MobileCardAction[]>(() => {
  const actions: MobileCardAction[] = []
  if (canUpdate.value) {
    actions.push({ key: "edit", label: "编辑" })
  }
  if (canResetPassword.value) {
    actions.push({ key: "reset", label: "重置密码" })
  }
  if (canAssignRoles.value) {
    actions.push({ key: "assign", label: "分配角色" })
  }
  if (canUpdate.value) {
    // 行状态不同导致按钮文案不同，文案固定为「启用/停用」，由状态徽标指示当前状态
    actions.push({ key: "toggle", label: "启用/停用", disabled: togglingId.value !== null })
  }
  return actions
})

// 筛选条件变化回到第一页，避免停留在越界页码上看到空列表
watch([keyword, statusFilter], () => {
  mobilePage.value = 1
})

// 数据变化（刷新 / 筛选）后收敛页码到合法范围
watch(mobileTotal, (total) => {
  const maxPage = Math.max(1, Math.ceil(total / mobilePageSize))
  if (mobilePage.value > maxPage) {
    mobilePage.value = maxPage
  }
})

function resetFilters() {
  keyword.value = ""
  statusFilter.value = "all"
}

function handleMobilePageChange(target: number) {
  mobilePage.value = target
}

/** 卡片操作分发：item 为 MobileCardList 的宽松行类型，转回 UserItem 复用桌面端逻辑 */
function handleMobileAction(key: string, item: MobileCardItem) {
  const user = item as unknown as UserItem
  if (key === "edit") {
    openEditDialog(user)
    return
  }
  if (key === "reset") {
    openResetPwdDialog(user)
    return
  }
  if (key === "assign") {
    openAssignRolesDialog(user)
    return
  }
  if (key === "toggle") {
    toggleStatus(user)
  }
}
// #endregion

onMounted(() => load())
</script>

<template>
  <div class="app-container">
    <!-- 桌面端：保持原有表格与行内操作 -->
    <el-card v-if="!isMobile" shadow="never">
      <template #header>
        <div class="card-header">
          <span>用户管理</span>
          <div>
            <el-button v-permission="['user:create']" type="primary" size="small" @click="openCreateDialog">
              新增用户
            </el-button>
            <el-button size="small" :loading="loading" @click="load()">
              刷新
            </el-button>
          </div>
        </div>
      </template>
      <el-table v-loading="loading" :data="list" border>
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column prop="username" label="用户名" min-width="120" />
        <el-table-column prop="display_name" label="显示名" min-width="120" />
        <el-table-column label="角色" min-width="160">
          <template #default="{ row }">
            <template v-if="row.roles">
              <el-tag v-for="r in String(row.roles).split(',')" :key="r" size="small" class="mr8">
                {{ r }}
              </el-tag>
            </template>
            <el-tag v-else size="small" type="info">
              无角色
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="80">
          <template #default="{ row }">
            <el-tag size="small" :type="Number(row.status) === 1 ? 'success' : 'danger'">
              {{ Number(row.status) === 1 ? "启用" : "停用" }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="创建时间" min-width="160" />
        <el-table-column label="操作" width="300" fixed="right">
          <template #default="{ row }">
            <el-button v-permission="['user:update']" size="small" link type="primary" @click="openEditDialog(row as UserItem)">
              编辑
            </el-button>
            <el-button v-permission="['user:update']" size="small" link :type="Number(row.status) === 1 ? 'danger' : 'success'" :disabled="togglingId !== null" @click="toggleStatus(row as UserItem)">
              {{ Number(row.status) === 1 ? "停用" : "启用" }}
            </el-button>
            <el-button v-permission="['user:reset_password']" size="small" link type="warning" @click="openResetPwdDialog(row as UserItem)">
              重置密码
            </el-button>
            <el-button v-permission="['user:assign_roles']" size="small" link type="primary" @click="openAssignRolesDialog(row as UserItem)">
              分配角色
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!loading && !list.length" description="暂无用户" />
      <div class="tips">
        保护规则：不能停用自己由后端校验（400 兜底）；角色变更后需重新登录生效（JWT 既有机制）。
      </div>
    </el-card>

    <!-- 移动端：折叠搜索 / 筛选 + 单列卡片 + 简化分页 -->
    <div v-else class="user-mobile">
      <div class="mobile-head">
        <h2 class="mobile-title">
          用户管理
        </h2>
        <span class="mobile-count">共 {{ mobileTotal }} 人</span>
      </div>

      <div class="mobile-ops">
        <el-button v-permission="['user:create']" type="primary" class="mobile-op-btn" @click="openCreateDialog">
          新增用户
        </el-button>
        <el-button class="mobile-op-btn" :loading="loading" @click="load()">
          刷新
        </el-button>
      </div>

      <!-- 搜索与筛选默认收起，点开才占空间 -->
      <el-button class="mobile-filter-toggle" @click="filtersOpen = !filtersOpen">
        {{ filtersOpen ? "收起搜索 / 筛选" : "搜索 / 筛选" }}
        <el-icon class="mobile-filter-icon" :class="{ 'is-open': filtersOpen }">
          <ArrowDown />
        </el-icon>
      </el-button>

      <el-collapse-transition>
        <div v-show="filtersOpen" class="mobile-filters">
          <el-input v-model="keyword" clearable placeholder="搜索用户名 / 显示名 / 角色" aria-label="搜索用户" />
          <el-select v-model="statusFilter" placeholder="状态" aria-label="按状态筛选">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="1" />
            <el-option label="停用" value="0" />
          </el-select>
          <el-button class="mobile-filter-reset" @click="resetFilters">
            重置筛选
          </el-button>
        </div>
      </el-collapse-transition>

      <MobileCardList
        :items="mobileItems"
        :loading="loading"
        :failed="failed"
        :total="mobileTotal"
        :page="mobilePage"
        :page-size="mobilePageSize"
        :title-getter="mobileTitle"
        :fields="mobileFields"
        status-key="status"
        :status-map="mobileStatusMap"
        :actions="mobileActions"
        :max-visible-actions="2"
        empty-text="暂无用户"
        @page-change="handleMobilePageChange"
        @retry="load()"
        @action="handleMobileAction"
      />

      <div class="tips">
        保护规则：不能停用自己由后端校验（400 兜底）；角色变更后需重新登录生效（JWT 既有机制）。
      </div>
    </div>

    <!-- 新增用户 -->
    <el-dialog
      v-model="createUserVisible"
      title="新增用户"
      :width="isMobile ? '100%' : '480px'"
      :fullscreen="isMobile"
      destroy-on-close
      class="user-dialog"
    >
      <el-form
        ref="createFormRef"
        :model="createForm"
        :rules="createFormRules"
        :label-width="isMobile ? undefined : '90px'"
        :label-position="isMobile ? 'top' : 'right'"
      >
        <el-form-item label="用户名" prop="username">
          <el-input v-model="createForm.username" placeholder="3~64 个字符，全局唯一" />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input v-model="createForm.password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
        <el-form-item label="显示名" prop="display_name">
          <el-input v-model="createForm.display_name" placeholder="选填" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="createForm.email" placeholder="选填" />
        </el-form-item>
        <el-form-item label="角色" prop="roles">
          <el-select v-model="createForm.roles" :loading="rolesLoading" multiple placeholder="选填，可多选" class="w-full">
            <el-option v-for="role in roleOptions" :key="role.name" :label="role.name" :value="role.name" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="createUserVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="submitting" @click="submitCreate">
            确定
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 编辑基本信息与启停 -->
    <el-dialog
      v-model="editUserVisible"
      title="编辑用户"
      :width="isMobile ? '100%' : '480px'"
      :fullscreen="isMobile"
      destroy-on-close
      class="user-dialog"
    >
      <el-form
        :model="editForm"
        :label-width="isMobile ? undefined : '90px'"
        :label-position="isMobile ? 'top' : 'right'"
      >
        <el-form-item label="用户名">
          <el-input :model-value="editingUsername" disabled />
        </el-form-item>
        <el-form-item label="显示名">
          <el-input v-model="editForm.display_name" placeholder="选填" />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="editForm.email" placeholder="留空则不修改邮箱" />
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="editForm.status">
            <el-radio :value="1">
              启用
            </el-radio>
            <el-radio :value="0">
              停用
            </el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="editUserVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="submitting" @click="submitEdit">
            保存
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 重置密码 -->
    <el-dialog
      v-model="resetPwdVisible"
      :title="`重置密码 - ${editingUsername}`"
      :width="isMobile ? '100%' : '420px'"
      :fullscreen="isMobile"
      destroy-on-close
      class="user-dialog"
    >
      <el-form
        ref="resetPwdFormRef"
        :model="resetPwdForm"
        :rules="resetPwdFormRules"
        :label-width="isMobile ? undefined : '90px'"
        :label-position="isMobile ? 'top' : 'right'"
      >
        <el-form-item label="新密码" prop="new_password">
          <el-input v-model="resetPwdForm.new_password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="resetPwdVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="submitting" @click="submitResetPwd">
            确定
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 分配角色 -->
    <el-dialog
      v-model="assignRolesVisible"
      :title="`分配角色 - ${editingUsername}`"
      :width="isMobile ? '100%' : '480px'"
      :fullscreen="isMobile"
      destroy-on-close
      class="user-dialog"
    >
      <el-form
        :model="assignForm"
        :label-width="isMobile ? undefined : '90px'"
        :label-position="isMobile ? 'top' : 'right'"
      >
        <el-form-item label="角色">
          <el-select v-model="assignForm.roles" :loading="rolesLoading" multiple placeholder="可多选，清空后提交表示移除全部角色" class="w-full">
            <el-option v-for="role in roleOptions" :key="role.name" :label="role.name" :value="role.name" />
          </el-select>
        </el-form-item>
      </el-form>
      <div class="tips">
        角色变更后需重新登录生效（JWT 既有机制）。
      </div>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="assignRolesVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="submitting" @click="submitAssignRoles">
            确定
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.mr8 {
  margin-right: 6px;
}
.tips {
  margin-top: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

// #region 移动端
.user-mobile {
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
.mobile-filter-toggle {
  width: 100%;
  min-height: 44px;
  margin: 0;
}
.mobile-filter-icon {
  margin-left: 4px;
  transition: transform 0.2s;
  &.is-open {
    transform: rotate(180deg);
  }
}
.mobile-filters {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  background: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
}
.mobile-filter-reset {
  min-height: 44px;
  margin: 0;
}
// #endregion

// 全屏弹窗（移动端）：头尾固定，仅表单主体滚动，提交按钮始终可见
:global(.user-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.user-dialog.is-fullscreen .el-dialog__header),
:global(.user-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.user-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

@media (max-width: 991px) {
  // 移动端表单控件触摸目标 ≥44px
  :global(.user-dialog .el-input__wrapper),
  :global(.user-dialog .el-select__wrapper) {
    min-height: 44px;
  }
  // 弹窗底部按钮全宽、均分，便于单手点击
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
