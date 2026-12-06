<script lang="ts" setup>
import type * as Permissions from "@@/apis/permissions/type"
import type { MobileCardAction, MobileCardItem } from "@@/components/MobileCardList/type"
import type { FormRules } from "element-plus"
import { createPermissionApi, deletePermissionApi, permissionsApi, updatePermissionApi } from "@@/apis/permissions"
import MobileCardList from "@@/components/MobileCardList/index.vue"
import { useDevice } from "@@/composables/useDevice"
import { checkPermission } from "@@/utils/permission"
import { ArrowDown } from "@element-plus/icons-vue"

/**
 * 权限管理页面
 * - 入口：/system/perm-mgmt；列表来自 GET /permissions（全量返回，无分页）
 * - 列表展示全部权限（标识 / 类型 / 描述 / 创建时间），支持新增 / 编辑 / 删除
 * - 类型标记 is_menu / is_button / is_api 可并存，全显标签；新增 / 编辑对话框三选至少一项
 * - 内置权限（status/analyze/events/config）不可删除：前端禁用 + 后端 400 兜底
 * - 桌面端（>=992px）：保持既有表格、新增弹窗与行内操作，行为不变
 * - 移动端（isMobile）：
 *   - 表格改为 MobileCardList 单列卡片（权限名 + 内置标记、类型标签、描述、创建时间）
 *   - 编辑 / 删除按 permission:update / permission:delete 过滤，仅 2 个操作全部直出
 *   - 搜索与类型筛选收进可折叠面板，分页改用组件内置的简化分页（全量数据前端筛选与分页）
 *   - 新增 / 编辑权限弹窗全屏，标签置顶、字段全宽、按钮 ≥44px
 */

/** 内置权限标识（PermissionItem 无内置标志字段，前端硬编码判定） */
const BUILTIN_NAMES = ["status", "analyze", "events", "config"]

/** 权限列表 */
const list = ref<Permissions.PermissionItem[]>([])

/** 列表加载中 */
const loading = ref(false)

/** 非静默加载失败标记：移动端由 MobileCardList 展示失败态与重试入口 */
const failed = ref(false)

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
  failed.value = false
  permissionsApi().then((data) => {
    list.value = data
  }).catch(() => {
    // 失败时置空列表不渲染旧数据：拦截器已自动弹错，页面不重复弹
    list.value = []
    failed.value = true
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

/** 删除权限（先确认，确认后才发请求） */
function handleDelete(row: Permissions.PermissionItem) {
  // 内置权限不可删除：桌面端按钮禁用，移动端卡片按钮无法按行禁用，这里统一兜底拦截
  if (isBuiltin(row)) {
    ElMessage.warning("内置权限不可删除")
    return
  }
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

// #region 移动端：设备判定、筛选、分页与卡片配置
const { isMobile } = useDevice()

/** 折叠筛选面板是否展开（默认收起，首屏以列表为主） */
const filtersOpen = ref(false)

/** 关键字：匹配权限标识 / 描述 */
const keyword = ref("")

/** 类型筛选：all 全部 / menu 菜单 / button 按钮 / api 接口 */
type TypeFilter = "all" | "menu" | "button" | "api"

const typeFilter = ref<TypeFilter>("all")

/** 类型筛选值到 PermissionItem 类型标记字段的映射 */
const TYPE_FLAG_KEY: Record<Exclude<TypeFilter, "all">, "is_menu" | "is_button" | "is_api"> = {
  menu: "is_menu",
  button: "is_button",
  api: "is_api"
}

/** 移动端分页（GET /permissions 返回全量数据，故在前端筛选后分页） */
const mobilePage = ref(1)

const mobilePageSize = 10

// 权限与桌面端操作一致：无权限的操作不下发到卡片
const canUpdate = computed(() => checkPermission(["permission:update"]))

const canDelete = computed(() => checkPermission(["permission:delete"]))

/** 按关键字与类型过滤后的行数据；关键字为空且类型为全部时即为全量列表 */
const filteredPermissions = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return list.value.filter((perm) => {
    if (typeFilter.value !== "all" && !perm[TYPE_FLAG_KEY[typeFilter.value]]) {
      return false
    }
    if (!kw) {
      return true
    }
    const haystack = [perm.name, perm.description].map(text => String(text ?? "").toLowerCase())
    return haystack.some(text => text.includes(kw))
  })
})

const mobileTotal = computed(() => filteredPermissions.value.length)

/** 当前页切片：MobileCardList 只负责展示，切片在本页完成 */
const mobileItems = computed(() => {
  const start = (mobilePage.value - 1) * mobilePageSize
  return filteredPermissions.value.slice(start, start + mobilePageSize) as unknown as MobileCardItem[]
})

/** 卡片操作：最多编辑 / 删除两个，全部直出（无权限的不下发） */
const mobileActions = computed<MobileCardAction[]>(() => {
  const actions: MobileCardAction[] = []
  if (canUpdate.value) {
    actions.push({ key: "edit", label: "编辑" })
  }
  if (canDelete.value) {
    actions.push({ key: "delete", label: "删除", danger: true })
  }
  return actions
})

// 筛选条件变化回到第一页，避免停留在越界页码上看到空列表
watch([keyword, typeFilter], () => {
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
  typeFilter.value = "all"
}

function handleMobilePageChange(target: number) {
  mobilePage.value = target
}

/** 卡片操作分发：item 为 MobileCardList 的宽松行类型，转回 PermissionItem 复用桌面端逻辑 */
function handleMobileAction(key: string, item: MobileCardItem) {
  const perm = item as unknown as Permissions.PermissionItem
  if (key === "edit") {
    handleEdit(perm)
    return
  }
  if (key === "delete") {
    handleDelete(perm)
  }
}
// #endregion

onMounted(load)
</script>

<template>
  <div class="app-container">
    <!-- 桌面端：保持原有表格与行内操作 -->
    <el-card v-if="!isMobile" shadow="never">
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

    <!-- 移动端：折叠搜索 / 类型筛选 + 单列卡片 + 简化分页 -->
    <div v-else class="perm-mobile">
      <div class="mobile-head">
        <h2 class="mobile-title">
          权限管理
        </h2>
        <span class="mobile-count">共 {{ mobileTotal }} 项</span>
      </div>

      <div class="mobile-ops">
        <el-button type="primary" class="mobile-op-btn" @click="handleCreate">
          新增权限
        </el-button>
        <el-button class="mobile-op-btn" :loading="loading" @click="load()">
          刷新
        </el-button>
      </div>

      <!-- 搜索与类型筛选默认收起，点开才占空间 -->
      <el-button class="mobile-filter-toggle" @click="filtersOpen = !filtersOpen">
        {{ filtersOpen ? "收起搜索 / 筛选" : "搜索 / 筛选" }}
        <el-icon class="mobile-filter-icon" :class="{ 'is-open': filtersOpen }">
          <ArrowDown />
        </el-icon>
      </el-button>

      <el-collapse-transition>
        <div v-show="filtersOpen" class="mobile-filters">
          <el-input v-model="keyword" clearable placeholder="搜索权限标识 / 描述" aria-label="搜索权限" />
          <el-select v-model="typeFilter" placeholder="权限类型" aria-label="按权限类型筛选">
            <el-option label="全部类型" value="all" />
            <el-option label="菜单" value="menu" />
            <el-option label="按钮" value="button" />
            <el-option label="接口" value="api" />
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
        :actions="mobileActions"
        :max-visible-actions="2"
        item-key="id"
        empty-text="暂无权限"
        @page-change="handleMobilePageChange"
        @retry="load()"
        @action="handleMobileAction"
      >
        <!-- 主信息：权限名 + 内置标记；类型标签可并存，全部展示 -->
        <template #item="{ item }">
          <div class="perm-card-head">
            <span class="perm-card-name">{{ (item as unknown as Permissions.PermissionItem).name }}</span>
            <el-tag
              v-if="isBuiltin(item as unknown as Permissions.PermissionItem)"
              type="danger"
              size="small"
            >
              内置
            </el-tag>
          </div>
          <div class="perm-card-types">
            <template v-if="hasTypeSelected(item as unknown as Permissions.PermissionItem)">
              <el-tag v-if="item.is_menu" type="success" size="small">
                菜单
              </el-tag>
              <el-tag v-if="item.is_button" type="warning" size="small">
                按钮
              </el-tag>
              <el-tag v-if="item.is_api" type="primary" size="small">
                接口
              </el-tag>
            </template>
            <span v-else class="perm-card-empty">-</span>
          </div>
          <p class="perm-card-desc">
            {{ item.description || "-" }}
          </p>
          <p class="perm-card-time">
            创建时间：{{ item.created_at || "-" }}
          </p>
        </template>
      </MobileCardList>
    </div>

    <!-- 新增权限 -->
    <el-dialog
      v-model="createVisible"
      title="新增权限"
      :width="isMobile ? '100%' : '480px'"
      :fullscreen="isMobile"
      class="perm-dialog"
    >
      <el-form
        ref="createFormRef"
        :model="createFormData"
        :rules="createFormRules"
        :label-width="isMobile ? undefined : '80px'"
        :label-position="isMobile ? 'top' : 'right'"
      >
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
        <div class="dialog-footer">
          <el-button @click="createVisible = false">
            取 消
          </el-button>
          <el-button type="primary" :loading="createSubmitting" @click="handleCreateSubmit">
            确 定
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 编辑权限（name 只读不可改，类型标记按行回显） -->
    <el-dialog
      v-model="editVisible"
      title="编辑权限"
      :width="isMobile ? '100%' : '480px'"
      :fullscreen="isMobile"
      class="perm-dialog"
    >
      <el-form
        :model="editFormData"
        :label-width="isMobile ? undefined : '80px'"
        :label-position="isMobile ? 'top' : 'right'"
      >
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
        <div class="dialog-footer">
          <el-button @click="editVisible = false">
            取 消
          </el-button>
          <el-button type="primary" :loading="editSubmitting" @click="handleEditSubmit">
            确 定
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

// #region 移动端
.perm-mobile {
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
// 卡片内容（由 #item 插槽渲染，需自带排版样式）
.perm-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.perm-card-name {
  flex: 1;
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--el-text-color-primary);
  word-break: break-all;
}
.perm-card-types {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}
.perm-card-empty {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.perm-card-desc {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-regular);
  word-break: break-all;
}
.perm-card-time {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
// #endregion

// 全屏弹窗（移动端）：头尾固定，仅表单主体滚动，提交按钮始终可达
:global(.perm-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.perm-dialog.is-fullscreen .el-dialog__header),
:global(.perm-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.perm-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

@media (max-width: 991px) {
  // 移动端表单控件与复选项目触摸目标 ≥44px
  :global(.perm-dialog .el-input__wrapper) {
    min-height: 44px;
  }
  :global(.perm-dialog .el-checkbox) {
    height: 44px;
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
