<script lang="ts" setup>
import type { FormInstance, FormRules } from "element-plus"
import type * as Permissions from "@/common/apis/permissions/type"
import type * as Roles from "@/common/apis/roles/type"
import { permissionsApi } from "@/common/apis/permissions"
import { createRoleApi, deleteRoleApi, rolesApi, updateRoleApi, updateRolePermissionsApi } from "@/common/apis/roles"

/**
 * 角色管理页
 * - 列表用 rolesApi()；新增 / 编辑描述 / 删除 / 分配权限对应契约的四个写接口
 * - admin 角色不做前端保护（删除 / 分配权限均可点），失败依赖后端 400 detail 中文提示
 * - 错误提示由拦截器统一弹出，页面 catch 只做上下文处理（保留对话框与已填内容、复位 loading、失败不刷新列表）
 */

// 角色列表
const loading = ref(false)
const roleList = ref<Roles.RoleItem[]>([])

/** 拉取角色列表；失败置空旧数据，拦截器已弹错 */
async function load() {
  loading.value = true
  try {
    roleList.value = await rolesApi()
  } catch {
    // 失败不渲染旧数据
    roleList.value = []
  } finally {
    loading.value = false
  }
}

// 权限选项（穿梭框数据源，value 取权限标识 name）
const permList = ref<Permissions.PermissionItem[]>([])
const permLoading = ref(false)

/** 穿梭框数据项 */
interface PermTransferItem {
  /** 权限标识（作为穿梭框 key 与提交值） */
  key: string
  /** 展示文案 */
  label: string
  /** 权限描述 */
  description: string
}

const permTransferData = computed<PermTransferItem[]>(() =>
  permList.value.map(perm => ({ key: perm.name, label: perm.name, description: perm.description }))
)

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
    await load()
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
    await load()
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
    await load()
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
    await load()
  } catch {
    // 失败列表不刷新，拦截器已弹错
  }
}

onMounted(() => {
  load()
  loadPermissions()
})
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <div class="toolbar">
        <el-button type="primary" @click="openCreate">
          新增角色
        </el-button>
        <el-button :loading="loading" @click="load">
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
          </template>
        </el-table-column>
        <el-table-column label="权限" min-width="220">
          <template #default="{ row }">
            <template v-if="row.permissions.length">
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
            <el-button link type="primary" @click="openAssign(row as Roles.RoleItem)">
              分配权限
            </el-button>
            <el-button link type="danger" @click="handleDelete(row as Roles.RoleItem)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 新增角色（含权限选择，默认空数组） -->
    <el-dialog v-model="createVisible" title="新增角色" width="600px" :close-on-click-modal="false">
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-width="90px">
        <el-form-item label="角色标识" prop="name">
          <el-input v-model="createForm.name" placeholder="3~64 位字母、数字或下划线，唯一" maxlength="64" />
        </el-form-item>
        <el-form-item label="描述" prop="description">
          <el-input v-model="createForm.description" type="textarea" :rows="2" maxlength="200" placeholder="选填" />
        </el-form-item>
        <el-form-item label="权限" prop="permissions">
          <el-transfer
            v-model="createForm.permissions"
            :data="permTransferData"
            :titles="['待选权限', '已选权限']"
          >
            <template #default="{ option }">
              <span class="perm-option">
                <span>{{ option.label }}</span>
                <span class="perm-option-desc">{{ option.description }}</span>
              </span>
            </template>
          </el-transfer>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="createSubmitting" @click="handleCreate">
          确定
        </el-button>
      </template>
    </el-dialog>

    <!-- 编辑描述（name 只读，仅 description 可编辑提交） -->
    <el-dialog v-model="editVisible" title="编辑角色描述" width="480px" :close-on-click-modal="false">
      <el-form label-width="90px">
        <el-form-item label="角色标识">
          <el-input :model-value="editForm.name" disabled />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="editForm.description" type="textarea" :rows="2" maxlength="200" placeholder="选填" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="editSubmitting" @click="handleEdit">
          保存
        </el-button>
      </template>
    </el-dialog>

    <!-- 分配权限（admin 行同样放行，失败依赖后端提示） -->
    <el-dialog v-model="assignVisible" :title="`分配权限：${assignRoleName}`" width="600px" :close-on-click-modal="false">
      <el-transfer
        v-model="assignPermissions"
        :data="permTransferData"
        :titles="['待选权限', '已选权限']"
      />
      <template #footer>
        <el-button @click="assignVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="assignSubmitting" @click="handleAssign">
          确定
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.toolbar {
  margin-bottom: 12px;
}
.perm-tag {
  margin-right: 6px;
  margin-bottom: 4px;
}
.cell-muted {
  color: var(--el-text-color-placeholder);
}
.perm-option {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.4;
}
.perm-option-desc {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
