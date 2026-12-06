<script lang="ts" setup>
import type * as Permissions from "@@/apis/permissions/type"
import type { FormRules } from "element-plus"
import { createPermissionApi, deletePermissionApi, permissionsApi, updatePermissionApi } from "@@/apis/permissions"

/**
 * 权限管理页面
 * - 列表展示全部权限（标识 / 类型 / 描述 / 创建时间），支持新增 / 编辑 / 删除
 * - 类型标记 is_menu / is_button / is_api 可并存，全显标签；新增 / 编辑对话框三选至少一项
 * - 内置权限（status/analyze/events/config）不可删除：前端禁用 + 后端 400 兜底
 * - 新增权限仅数据层生效并重拉列表，不自动生成路由、不联动全权限集合
 */

/** 内置权限标识（PermissionItem 无内置标志字段，前端硬编码判定） */
const BUILTIN_NAMES = ["status", "analyze", "events", "config"]

/** 权限列表 */
const list = ref<Permissions.PermissionItem[]>([])

/** 列表加载中 */
const loading = ref(false)

/** 新增对话框可见性 */
const createVisible = ref(false)

/** 新增提交中 */
const createSubmitting = ref(false)

/** 编辑描述对话框可见性 */
const editVisible = ref(false)

/** 编辑提交中 */
const editSubmitting = ref(false)

/** 当前编辑的权限（name 只读展示） */
const editing = ref<Permissions.PermissionItem | null>(null)

/** 新增表单元素的引用 */
const createFormRef = useTemplateRef("createFormRef")

/** 新增表单数据 */
const createFormData = reactive({
  name: "",
  description: "",
  is_menu: false,
  is_button: false,
  is_api: false
})

/** 编辑表单数据（请求体始终携带 description 与三个类型标记） */
const editFormData = reactive({
  description: "",
  is_menu: false,
  is_button: false,
  is_api: false
})

/** 新增表单校验规则（唯一性由后端 400 兜底提示） */
const createFormRules: FormRules = {
  name: [
    { required: true, message: "请输入权限标识", trigger: "blur" },
    { pattern: /^\w{3,64}$/, message: "权限标识须为 3~64 位字母、数字或下划线", trigger: "blur" }
  ]
}

/** 是否至少勾选了一个权限类型（前端预校验，后端 400 兜底） */
function hasTypeSelected(formData: Pick<Permissions.PermissionItem, "is_menu" | "is_button" | "is_api">) {
  return formData.is_menu || formData.is_button || formData.is_api
}

/** 拉取权限列表 */
function load() {
  loading.value = true
  permissionsApi().then((data) => {
    list.value = data
  }).catch(() => {
    // 失败时置空列表不渲染旧数据：拦截器已自动弹错，页面不重复弹
    list.value = []
  }).finally(() => {
    loading.value = false
  })
}

/** 判断是否内置权限 */
function isBuiltin(row: Permissions.PermissionItem) {
  return BUILTIN_NAMES.includes(row.name)
}

/** 打开新增对话框 */
function handleCreate() {
  createFormData.name = ""
  createFormData.description = ""
  createFormData.is_menu = false
  createFormData.is_button = false
  createFormData.is_api = false
  createVisible.value = true
}

/** 提交新增权限 */
function handleCreateSubmit() {
  if (!hasTypeSelected(createFormData)) {
    ElMessage.warning("权限类型至少选择一项")
    return
  }
  createFormRef.value?.validate((valid) => {
    if (!valid) return
    createSubmitting.value = true
    createPermissionApi({
      name: createFormData.name,
      description: createFormData.description,
      is_menu: createFormData.is_menu,
      is_button: createFormData.is_button,
      is_api: createFormData.is_api
    }).then(() => {
      ElMessage.success("新增成功")
      createVisible.value = false
      load()
    }).catch(() => {
      // 失败保留已填内容且列表不刷新：拦截器已弹出 detail 中文提示
    }).finally(() => {
      createSubmitting.value = false
    })
  })
}

/** 打开编辑对话框（按该行回显描述与类型标记） */
function handleEdit(row: Permissions.PermissionItem) {
  editing.value = row
  editFormData.description = row.description
  editFormData.is_menu = row.is_menu
  editFormData.is_button = row.is_button
  editFormData.is_api = row.is_api
  editVisible.value = true
}

/** 提交编辑（始终携带三个类型标记；清空后提交 description: "" 允许清空） */
function handleEditSubmit() {
  if (!editing.value) return
  if (!hasTypeSelected(editFormData)) {
    ElMessage.warning("权限类型至少选择一项")
    return
  }
  editSubmitting.value = true
  updatePermissionApi(editing.value.id, {
    description: editFormData.description,
    is_menu: editFormData.is_menu,
    is_button: editFormData.is_button,
    is_api: editFormData.is_api
  }).then(() => {
    ElMessage.success("保存成功")
    editVisible.value = false
    load()
  }).catch(() => {
    // 失败保留已填内容且列表不刷新：拦截器已弹出 detail 中文提示
  }).finally(() => {
    editSubmitting.value = false
  })
}

/** 删除权限（先确认，确认后才发请求；内置权限按钮已禁用不会走到这里） */
function handleDelete(row: Permissions.PermissionItem) {
  ElMessageBox.confirm(`确定删除权限「${row.name}」？`, "提示", { type: "warning" }).then(() => {
    deletePermissionApi(row.id).then(() => {
      ElMessage.success("删除成功")
      load()
    }).catch(() => {
      // 失败不刷新列表：拦截器已弹出 detail 中文提示（内置权限 400 / 仍有角色绑定 / 404）
    })
  }).catch(() => {
    // 取消删除：不发请求
  })
}

onMounted(load)
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <template #header>
        <div class="card-header">
          <span>权限管理</span>
          <el-button type="primary" @click="handleCreate">
            新增权限
          </el-button>
        </div>
      </template>

      <el-table v-loading="loading" :data="list" border>
        <el-table-column label="权限标识" width="200">
          <template #default="{ row }">
            <el-tag :type="isBuiltin(row as Permissions.PermissionItem) ? 'danger' : 'primary'">
              {{ row.name }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="160">
          <template #default="{ row }">
            <!-- is_menu / is_button / is_api 可并存，全部显示 -->
            <template v-if="hasTypeSelected(row as Permissions.PermissionItem)">
              <el-tag v-if="row.is_menu" type="success" class="type-tag">
                菜单
              </el-tag>
              <el-tag v-if="row.is_button" type="warning" class="type-tag">
                按钮
              </el-tag>
              <el-tag v-if="row.is_api" type="primary" class="type-tag">
                接口
              </el-tag>
            </template>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="描述" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.description || "-" }}
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="创建时间" width="200" />
        <el-table-column label="操作" width="180">
          <template #default="{ row }">
            <el-button link type="primary" @click="handleEdit(row as Permissions.PermissionItem)">
              编辑
            </el-button>
            <!-- 内置权限：删除按钮禁用 + tooltip 提示 -->
            <el-tooltip v-if="isBuiltin(row as Permissions.PermissionItem)" content="内置权限不可删除" placement="top">
              <span class="delete-wrapper">
                <el-button link type="danger" disabled>
                  删除
                </el-button>
              </span>
            </el-tooltip>
            <el-button v-else link type="danger" @click="handleDelete(row as Permissions.PermissionItem)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 新增权限 -->
    <el-dialog v-model="createVisible" title="新增权限" width="480px">
      <el-form ref="createFormRef" :model="createFormData" :rules="createFormRules" label-width="80px">
        <el-form-item label="权限标识" prop="name">
          <el-input v-model.trim="createFormData.name" placeholder="3~64 位字母、数字或下划线" maxlength="64" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model.trim="createFormData.description" type="textarea" :rows="3" placeholder="选填" />
        </el-form-item>
        <el-form-item label="权限类型">
          <el-checkbox v-model="createFormData.is_menu">
            菜单
          </el-checkbox>
          <el-checkbox v-model="createFormData.is_button">
            按钮
          </el-checkbox>
          <el-checkbox v-model="createFormData.is_api">
            接口
          </el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">
          取 消
        </el-button>
        <el-button type="primary" :loading="createSubmitting" @click="handleCreateSubmit">
          确 定
        </el-button>
      </template>
    </el-dialog>

    <!-- 编辑权限（name 只读不可改，类型标记按行回显） -->
    <el-dialog v-model="editVisible" title="编辑权限" width="480px">
      <el-form :model="editFormData" label-width="80px">
        <el-form-item label="权限标识">
          <el-input :model-value="editing?.name" disabled />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model.trim="editFormData.description" type="textarea" :rows="3" placeholder="可为空，保存后即清空描述" />
        </el-form-item>
        <el-form-item label="权限类型">
          <el-checkbox v-model="editFormData.is_menu">
            菜单
          </el-checkbox>
          <el-checkbox v-model="editFormData.is_button">
            按钮
          </el-checkbox>
          <el-checkbox v-model="editFormData.is_api">
            接口
          </el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">
          取 消
        </el-button>
        <el-button type="primary" :loading="editSubmitting" @click="handleEditSubmit">
          确 定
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
.delete-wrapper {
  display: inline-flex;
  margin-left: 12px;
  vertical-align: middle;
}
.type-tag {
  margin-right: 6px;
  &:last-of-type {
    margin-right: 0;
  }
}
</style>
