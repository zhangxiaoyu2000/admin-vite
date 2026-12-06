<script lang="ts" setup>
import type { RoleItem } from "@@/apis/roles/type"
import type { UpdateUserRequestData, UserItem } from "@@/apis/system/type"
import type { FormInstance, FormRules } from "element-plus"
import { rolesApi } from "@@/apis/roles"
import { createUserApi, updateUserApi, updateUserPasswordApi, updateUserRolesApi, usersApi } from "@@/apis/system"

const loading = ref(false)

const list = ref<UserItem[]>([])

// 刷新列表；silent 为 true 时用于操作成功后的静默重拉（不显示 loading，失败时保留旧数据）
async function load(silent = false) {
  if (!silent) {
    loading.value = true
  }
  try {
    list.value = await usersApi()
  } catch {
    // 拦截器已自动弹错；非静默加载失败时列表置空，静默刷新失败保留旧数据
    if (!silent) {
      list.value = []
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

onMounted(() => load())
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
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

    <!-- 新增用户 -->
    <el-dialog v-model="createUserVisible" title="新增用户" width="480px" destroy-on-close>
      <el-form ref="createFormRef" :model="createForm" :rules="createFormRules" label-width="90px">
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
        <el-button @click="createUserVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">
          确定
        </el-button>
      </template>
    </el-dialog>

    <!-- 编辑基本信息与启停 -->
    <el-dialog v-model="editUserVisible" title="编辑用户" width="480px" destroy-on-close>
      <el-form :model="editForm" label-width="90px">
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
        <el-button @click="editUserVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" @click="submitEdit">
          保存
        </el-button>
      </template>
    </el-dialog>

    <!-- 重置密码 -->
    <el-dialog v-model="resetPwdVisible" :title="`重置密码 - ${editingUsername}`" width="420px" destroy-on-close>
      <el-form ref="resetPwdFormRef" :model="resetPwdForm" :rules="resetPwdFormRules" label-width="90px">
        <el-form-item label="新密码" prop="new_password">
          <el-input v-model="resetPwdForm.new_password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="resetPwdVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" @click="submitResetPwd">
          确定
        </el-button>
      </template>
    </el-dialog>

    <!-- 分配角色 -->
    <el-dialog v-model="assignRolesVisible" :title="`分配角色 - ${editingUsername}`" width="480px" destroy-on-close>
      <el-form :model="assignForm" label-width="90px">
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
        <el-button @click="assignRolesVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" @click="submitAssignRoles">
          确定
        </el-button>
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
</style>
