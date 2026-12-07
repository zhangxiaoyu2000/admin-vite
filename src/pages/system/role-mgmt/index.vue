<script lang="ts" setup>
import type { MobileCardAction, MobileCardField, MobileCardItem } from "@@/components/MobileCardList/type"
import type { FormInstance, FormRules } from "element-plus"
import type * as Permissions from "@/common/apis/permissions/type"
import type * as Roles from "@/common/apis/roles/type"
import MobileCardList from "@@/components/MobileCardList/index.vue"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"
import { permissionsApi } from "@/common/apis/permissions"
import { createRoleApi, deleteRoleApi, rolesApi, updateRoleApi, updateRolePermissionsApi } from "@/common/apis/roles"
import PermissionGroupPicker from "./components/PermissionGroupPicker.vue"

/**
 * 角色管理页
 * - 列表用 rolesApi()；新增 / 编辑描述 / 删除 / 分配权限对应契约的四个写接口
 * - admin 角色不做前端保护（删除 / 分配权限均可点），失败依赖后端 400 detail 中文提示
 * - 权限选择用 PermissionGroupPicker 按菜单 / 按钮 / 接口三组勾选，提交仍为权限名数组
 * - 错误提示由拦截器统一弹出，页面 catch 只做上下文处理（保留对话框与已填内容、复位 loading、失败不刷新列表）
 * - 桌面端（>=992px）：保持既有工具栏 + 表格 + 行内操作，交互不变
 * - 移动端（isMobile）：
 *   - 表格改为 MobileCardList 单列卡片（主信息：角色名，次信息：描述，附加：权限数）
 *   - 操作「编辑 / 删除」直出（≤2），「分配权限」收进「更多」；均按 role:* 权限过滤
 *   - 新增 / 编辑 / 分配权限弹窗全屏，标签置顶、字段全宽、按钮 ≥44px
 *   - 权限分组选择器纵向排布、可滚动、分组可展开收起（见 PermissionGroupPicker）
 */

// 角色列表
const loading = ref(false)
const roleList = ref<Roles.RoleItem[]>([])

/** admin 为内置角色：权限由代码通配，页面只读展示 */
function isAdminRole(row: { name?: string }) {
  return row.name === "admin"
}

/** 非静默加载失败标记：移动端由 MobileCardList 展示失败态与重试入口 */
const failed = ref(false)

/** 拉取角色列表；silent 为 true 时静默重拉（不显示 loading，失败保留旧数据），非静默失败置空旧数据，拦截器已弹错 */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    roleList.value = await rolesApi()
  } catch {
    // 失败不渲染旧数据；静默刷新失败保留旧数据
    if (!silent) {
      roleList.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}

// 权限选项（分组勾选数据源，value 取权限标识 name）
const permList = ref<Permissions.PermissionItem[]>([])
const permLoading = ref(false)

/** 拉取权限选项；失败选项保持为空（拦截器已弹错），下次打开对话框可重试 */
async function loadPermissions() {
  if (permLoading.value || permList.value.length > 0) return
  permLoading.value = true
  try {
    permList.value = await permissionsApi()
  } catch {
    // 选项保持为空，页面不崩溃
  } finally {
    permLoading.value = false
  }
}

// 新增角色
const createVisible = ref(false)
const createSubmitting = ref(false)
const createFormRef = ref<FormInstance>()
const createForm = reactive({
  /** 角色标识 */
  name: "",
  /** 角色描述 */
  description: "",
  /** 绑定的权限标识 */
  permissions: [] as string[]
})
const createRules: FormRules = {
  name: [
    { required: true, message: "请输入角色标识", trigger: "blur" },
    { pattern: /^\w{3,64}$/, message: "角色标识为 3~64 位字母、数字或下划线", trigger: "blur" }
  ]
}

/** 打开新增对话框（权限选择默认空数组） */
function openCreate() {
  createForm.name = ""
  createForm.description = ""
  createForm.permissions = []
  createVisible.value = true
  loadPermissions()
}

/** 提交新增；失败保留对话框与已填内容，列表不刷新 */
async function handleCreate() {
  const valid = await createFormRef.value?.validate().catch(() => false)
  if (!valid) return
  createSubmitting.value = true
  try {
    await createRoleApi({
      name: createForm.name,
      description: createForm.description,
      permissions: [...createForm.permissions]
    })
    ElMessage.success("新增角色成功")
    createVisible.value = false
    await load(true)
  } catch {
    // 失败保留对话框与已填内容，拦截器已弹错
  } finally {
    createSubmitting.value = false
  }
}

// 编辑描述
const editVisible = ref(false)
const editSubmitting = ref(false)
const editForm = reactive({
  /** 角色 ID */
  id: 0,
  /** 角色标识（只读展示，不可修改） */
  name: "",
  /** 角色描述 */
  description: ""
})

function openEdit(row: Roles.RoleItem) {
  editForm.id = row.id
  editForm.name = row.name
  editForm.description = row.description
  editVisible.value = true
}

/** 提交编辑；请求体仅含 description，失败保留对话框不刷新列表 */
async function handleEdit() {
  editSubmitting.value = true
  try {
    await updateRoleApi(editForm.id, { description: editForm.description })
    ElMessage.success("保存成功")
    editVisible.value = false
    await load(true)
  } catch {
    // 失败保留对话框，拦截器已弹错
  } finally {
    editSubmitting.value = false
  }
}

// 分配权限
const assignVisible = ref(false)
const assignSubmitting = ref(false)
const assignRoleId = ref(0)
const assignRoleName = ref("")
const assignPermissions = ref<string[]>([])

function openAssign(row: Roles.RoleItem) {
  assignRoleId.value = row.id
  assignRoleName.value = row.name
  assignPermissions.value = [...row.permissions]
  assignVisible.value = true
  loadPermissions()
}

/** 提交分配权限；可空数组清空权限，失败保留对话框不刷新列表 */
async function handleAssign() {
  assignSubmitting.value = true
  try {
    await updateRolePermissionsApi(assignRoleId.value, { permissions: [...assignPermissions.value] })
    ElMessage.success("分配权限成功")
    assignVisible.value = false
    await load(true)
  } catch {
    // 失败保留对话框，拦截器已弹错
  } finally {
    assignSubmitting.value = false
  }
}

// 删除角色
/** 删除前先确认；admin 不可删 / 有用户绑定等错误由拦截器弹 detail，列表不刷新 */
async function handleDelete(row: Roles.RoleItem) {
  try {
    await ElMessageBox.confirm(`确定删除角色「${row.name}」吗？删除后不可恢复。`, "删除确认", {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消"
    })
  } catch {
    // 用户取消
    return
  }
  try {
    await deleteRoleApi(row.id)
    ElMessage.success("删除成功")
    await load(true)
  } catch {
    // 失败列表不刷新，拦截器已弹错
  }
}

// #region 移动端：设备判定、卡片配置与操作分发
const { isMobile } = useDevice()

// 卡片操作与桌面端权限点对齐：无权限的操作不下发到移动端卡片
const canCreateRole = computed(() => checkPermission(["role:create"]))
const canUpdateRole = computed(() => checkPermission(["role:update"]))
const canDeleteRole = computed(() => checkPermission(["role:delete"]))
const canAssignPermissions = computed(() => checkPermission(["role:assign_permissions"]))

/** 角色列表不分页（GET /roles 返回全列表），移动端固定单页：页大小取列表长度避免翻页丢数据 */
const mobilePageSize = computed(() => Math.max(roleList.value.length, 1))

/** MobileCardList 的行数据类型为宽松 Record，这里仅做类型桥接，字段原样透传 */
const mobileItems = computed(() => roleList.value as unknown as MobileCardItem[])

/** 次信息：角色描述，空值行由组件自动跳过 */
const mobileSubtitleKeys: string[] = ["description"]

/** 附加字段：权限数为已绑定权限条目数（与桌面端标签数量一致） */
const mobileFields: MobileCardField[] = [
  {
    label: "权限数",
    getter: (item) => {
      const role = item as unknown as Roles.RoleItem
      return isAdminRole(role) ? "全部（代码通配）" : `${role.permissions.length} 项`
    }
  }
]

/** 卡片操作：编辑 / 删除直出（≤2），分配权限收进「更多」 */
const mobileActions = computed<MobileCardAction[]>(() => {
  const actions: MobileCardAction[] = []
  if (canUpdateRole.value) {
    actions.push({ key: "edit", label: "编辑" })
  }
  if (canDeleteRole.value) {
    actions.push({ key: "delete", label: "删除", danger: true })
  }
  if (canAssignPermissions.value) {
    actions.push({ key: "assign", label: "分配权限" })
  }
  return actions
})

/** 卡片操作分发：item 为 MobileCardList 的宽松行类型，转回 RoleItem 复用桌面端逻辑 */
function handleMobileAction(key: string, item: MobileCardItem) {
  const role = item as unknown as Roles.RoleItem
  if (key === "edit") {
    openEdit(role)
    return
  }
  if (key === "delete") {
    handleDelete(role)
    return
  }
  if (key === "assign") {
    if (!isAdminRole(role)) {
      openAssign(role)
    }
  }
}
// #endregion

onMounted(() => {
  load()
  loadPermissions()
})
</script>

<template>
  <div class="app-container">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      class="admin-alert"
      title="admin 为内置管理员：拥有全部权限（代码通配），权限列只读展示，新增权限点自动生效。"
    />
    <!-- 桌面端：保持原有工具栏 + 表格与行内操作 -->
    <el-card v-if="!isMobile" shadow="never">
      <div class="toolbar">
        <el-button type="primary" @click="openCreate">
          新增角色
        </el-button>
        <el-button :loading="loading" @click="load()">
          刷新
        </el-button>
      </div>

      <el-table v-loading="loading" :data="roleList" border>
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column prop="name" label="角色标识" min-width="140" />
        <el-table-column label="描述" min-width="180">
          <template #default="{ row }">
            <span v-if="row.description">{{ row.description }}</span>
            <span v-else class="cell-muted">—</span>
            <el-tag v-if="isAdminRole(row)" size="small" type="warning" effect="plain" class="admin-tag">
              内置管理员，全部权限（代码通配）
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="权限" min-width="220">
          <template #default="{ row }">
            <template v-if="isAdminRole(row)">
              <el-tag size="small" type="success">
                全部权限（代码通配）
              </el-tag>
              <div class="cell-muted admin-perm-hint">
                只读展示：新增权限点自动生效，无需手动分配。
              </div>
            </template>
            <template v-else-if="row.permissions.length">
              <el-tag v-for="perm in row.permissions" :key="perm" size="small" class="perm-tag">
                {{ perm }}
              </el-tag>
            </template>
            <span v-else class="cell-muted">未分配</span>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="创建时间" min-width="170" />
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openEdit(row as Roles.RoleItem)">
              编辑
            </el-button>
            <el-button link type="primary" :disabled="isAdminRole(row)" @click="openAssign(row as Roles.RoleItem)">
              分配权限
            </el-button>
            <el-button link type="danger" @click="handleDelete(row as Roles.RoleItem)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 移动端：单列卡片 + 简化分页（角色全量列表，单页即可） -->
    <div v-else class="role-mobile">
      <div class="mobile-head">
        <h2 class="mobile-title">
          角色管理
        </h2>
        <span class="mobile-count">共 {{ roleList.length }} 个</span>
      </div>

      <div class="mobile-ops">
        <el-button v-if="canCreateRole" type="primary" class="mobile-op-btn" @click="openCreate">
          新增角色
        </el-button>
        <el-button class="mobile-op-btn" :loading="loading" @click="load()">
          刷新
        </el-button>
      </div>

      <MobileCardList
        :items="mobileItems"
        :loading="loading"
        :failed="failed"
        :total="roleList.length"
        :page="1"
        :page-size="mobilePageSize"
        title-key="name"
        :subtitle-keys="mobileSubtitleKeys"
        :fields="mobileFields"
        :actions="mobileActions"
        :max-visible-actions="2"
        empty-text="暂无角色"
        @retry="load()"
        @action="handleMobileAction"
      />
    </div>

    <!-- 新增角色（含权限选择，默认空数组） -->
    <el-dialog
      v-model="createVisible"
      title="新增角色"
      :width="isMobile ? '100%' : '600px'"
      :fullscreen="isMobile"
      :close-on-click-modal="false"
      class="role-dialog"
    >
      <el-form
        ref="createFormRef"
        :model="createForm"
        :rules="createRules"
        :label-width="isMobile ? undefined : '90px'"
        :label-position="isMobile ? 'top' : 'right'"
      >
        <el-form-item label="角色标识" prop="name">
          <el-input v-model="createForm.name" placeholder="3~64 位字母、数字或下划线，唯一" maxlength="64" />
        </el-form-item>
        <el-form-item label="描述" prop="description">
          <el-input v-model="createForm.description" type="textarea" :rows="2" maxlength="200" placeholder="选填" />
        </el-form-item>
        <el-form-item label="权限" prop="permissions">
          <PermissionGroupPicker v-model="createForm.permissions" :options="permList" />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="createVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="createSubmitting" @click="handleCreate">
            确定
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 编辑描述（name 只读，仅 description 可编辑提交） -->
    <el-dialog
      v-model="editVisible"
      title="编辑角色描述"
      :width="isMobile ? '100%' : '480px'"
      :fullscreen="isMobile"
      :close-on-click-modal="false"
      class="role-dialog"
    >
      <el-form
        :label-width="isMobile ? undefined : '90px'"
        :label-position="isMobile ? 'top' : 'right'"
      >
        <el-form-item label="角色标识">
          <el-input :model-value="editForm.name" disabled />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="editForm.description" type="textarea" :rows="2" maxlength="200" placeholder="选填" />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="editVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="editSubmitting" @click="handleEdit">
            保存
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 分配权限（admin 行同样放行，失败依赖后端提示） -->
    <el-dialog
      v-model="assignVisible"
      :title="`分配权限：${assignRoleName}`"
      :width="isMobile ? '100%' : '600px'"
      :fullscreen="isMobile"
      :close-on-click-modal="false"
      class="role-dialog"
    >
      <PermissionGroupPicker v-model="assignPermissions" :options="permList" />
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="assignVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="assignSubmitting" @click="handleAssign">
            确定
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.toolbar {
  margin-bottom: 12px;
}
.admin-alert {
  margin-bottom: 12px;
}
.admin-tag {
  margin-left: 8px;
}
.admin-perm-hint {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
}
.perm-tag {
  margin-right: 6px;
  margin-bottom: 4px;
}
.cell-muted {
  color: var(--el-text-color-placeholder);
}

// #region 移动端
.role-mobile {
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
// #endregion

// 全屏弹窗（移动端）：头尾固定，仅表单主体滚动，提交按钮始终可见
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
  // 移动端表单控件触摸目标 ≥44px
  :global(.role-dialog .el-input__wrapper),
  :global(.role-dialog .el-textarea__inner) {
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
