<script lang="ts" setup>
import type * as Cd from "@@/apis/cd/type"
import type { FormInstance, FormRules, TreeInstance } from "element-plus"
import { createFolderApi, deleteFolderApi, deleteProjectApi, getTreeApi, updateFolderApi } from "@@/apis/cd"
import ProjectDialog from "./components/ProjectDialog.vue"

/**
 * 项目目录页（/projects，菜单路由由 Orchestrator 登记，本页不建路由）
 * - 左侧常驻目录树 + 右侧内容区（网格卡片/列表两种视图切换）
 * - 右键菜单：空白处→新建文件夹/新建项目；文件夹→新建子文件夹/重命名/删除；项目→编辑/删除/进入详情
 * - 视图与侧栏折叠状态存 localStorage（键在本组件内定义，不改 cache-key.ts）
 * - 项目详情页路由由 #40 登记为隐藏路由，此处只用 path 跳转，不依赖路由 name
 */

// 本页 localStorage 偏好键（组件内常量，遵循 cache-key.ts 的字符串风格但不集中登记）
const VIEW_MODE_KEY = "projects.view-mode"
const SIDEBAR_COLLAPSED_KEY = "projects.sidebar-collapsed"

/** 读取 localStorage 字符串（隐私模式等异常时退回默认值） */
function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** 写入 localStorage（异常时静默忽略，不影响页面功能） */
function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // 忽略写入失败（如隐私模式配额限制）
  }
}

// 视图偏好：grid 网格卡片 / list 列表，默认网格
const viewMode = ref<"grid" | "list">(readStorage(VIEW_MODE_KEY) === "list" ? "list" : "grid")

watch(viewMode, mode => writeStorage(VIEW_MODE_KEY, mode))

// 侧栏折叠状态：默认展开
const sidebarCollapsed = ref(readStorage(SIDEBAR_COLLAPSED_KEY) === "1")

watch(sidebarCollapsed, collapsed => writeStorage(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0"))

const loading = ref(false)

// 目录树原始数据：folders 树形嵌套 + projects 按 folder_id 归属（扁平列表）
const folders = ref<Cd.FolderNode[]>([])

const projects = ref<Cd.ProjectItem[]>([])

// 当前选中的文件夹 ID（null=根级「全部项目」）
const selectedFolderId = ref<number | null>(null)

const treeRef = ref<TreeInstance>()

/** 递归查找文件夹节点 */
function findFolder(list: Cd.FolderNode[], id: number): Cd.FolderNode | null {
  for (const node of list) {
    if (node.id === id) {
      return node
    }
    const found = findFolder(node.children, id)
    if (found) {
      return found
    }
  }
  return null
}

// 树数据：首位放虚拟根节点（id=0，仅用于展示与选中根级），点击后 selectedFolderId 归 null
const treeData = computed<Cd.FolderNode[]>(() => [
  { id: 0, name: "全部项目", parent_id: null, children: folders.value }
])

/** 刷新树；silent=true 用于操作成功后的静默重拉（不显示 loading，失败保留旧数据） */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
  }
  try {
    const res = await getTreeApi()
    folders.value = res.folders
    projects.value = res.projects
  } catch {
    // 拦截器已自动弹错；主动加载失败时清空数据，静默刷新失败保留旧数据
    if (!silent) {
      folders.value = []
      projects.value = []
    }
  } finally {
    loading.value = false
  }
}

/** el-tree 节点点击：虚拟根（id=0）归位为根级 null */
function handleNodeClick(data: Cd.FolderNode) {
  selectedFolderId.value = data.id === 0 ? null : data.id
}

/** 内容区文件夹卡片点击：选中该文件夹并同步树高亮 */
function selectFolder(id: number) {
  selectedFolderId.value = id
  treeRef.value?.setCurrentKey(id)
}

/** 选中文件夹节点（null=根级） */
const currentFolder = computed(() => (selectedFolderId.value === null ? null : findFolder(folders.value, selectedFolderId.value)))

// 内容区展示的子文件夹：根级展示一级文件夹，文件夹内展示其 children
const subFolders = computed(() => {
  if (selectedFolderId.value === null) {
    return folders.value
  }
  return currentFolder.value?.children ?? []
})

// 内容区展示的项目：归属当前选中文件夹（根级无项目，契约要求项目必须挂在文件夹下）
const currentProjects = computed(() =>
  projects.value.filter(p => p.folder_id === selectedFolderId.value)
)

// ==================== 右键菜单 ====================

type ContextTarget
  = | { type: "blank" }
    | { type: "folder", folder: Cd.FolderNode }
    | { type: "project", project: Cd.ProjectItem }

const contextVisible = ref(false)

const contextX = ref(0)

const contextY = ref(0)

const contextTarget = ref<ContextTarget>({ type: "blank" })

interface MenuItem {
  label: string
  action: () => void
}

/** 右键菜单项按目标类型生成 */
const menuItems = computed<MenuItem[]>(() => {
  const target = contextTarget.value
  if (target.type === "blank") {
    return [
      { label: "新建文件夹", action: () => openFolderDialog("create", selectedFolderId.value) },
      { label: "新建项目", action: openCreateProject },
      { label: "刷新", action: () => load(true) }
    ]
  }
  if (target.type === "folder") {
    return [
      { label: "新建子文件夹", action: () => openFolderDialog("create", target.folder.id) },
      { label: "重命名", action: () => openFolderDialog("rename", null, target.folder) },
      { label: "删除", action: () => handleDeleteFolder(target.folder) }
    ]
  }
  return [
    { label: "编辑", action: () => openEditProject(target.project) },
    { label: "删除", action: () => handleDeleteProject(target.project) },
    { label: "进入详情", action: () => goDetail(target.project) }
  ]
})

/** 在指定位置打开右键菜单 */
function openContextMenu(event: MouseEvent, target: ContextTarget) {
  contextTarget.value = target
  contextX.value = event.clientX
  contextY.value = event.clientY
  contextVisible.value = true
}

/** 点击菜单项执行动作并关闭菜单 */
function handleMenuClick(item: MenuItem) {
  contextVisible.value = false
  item.action()
}

// ==================== 文件夹新建/重命名/删除 ====================

const folderDialogVisible = ref(false)

const folderMode = ref<"create" | "rename">("create")

const folderSubmitting = ref(false)

const folderFormRef = ref<FormInstance>()

const folderForm = reactive({
  name: ""
})

// 新建文件夹的目标父级（null=根级）；重命名时不需要
const folderParentId = ref<number | null>(null)

// 重命名的目标文件夹
const renamingFolder = ref<Cd.FolderNode | null>(null)

const folderDialogTitle = computed(() => (folderMode.value === "create" ? "新建文件夹" : "重命名文件夹"))

const folderFormRules: FormRules = {
  name: [
    { required: true, message: "请输入文件夹名称", trigger: "blur" }
  ]
}

/** 打开文件夹弹窗：create 需要父级 ID（null=根级），rename 需要目标文件夹 */
function openFolderDialog(mode: "create" | "rename", parentId: number | null, folder?: Cd.FolderNode) {
  folderMode.value = mode
  folderParentId.value = parentId
  renamingFolder.value = folder ?? null
  folderForm.name = mode === "rename" ? folder?.name ?? "" : ""
  folderDialogVisible.value = true
  nextTick(() => folderFormRef.value?.clearValidate())
}

async function submitFolder() {
  const valid = await folderFormRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const name = folderForm.name.trim()
  folderSubmitting.value = true
  try {
    if (folderMode.value === "create") {
      await createFolderApi({ name, parent_id: folderParentId.value })
      ElMessage.success("新建文件夹成功")
    } else {
      if (!renamingFolder.value) {
        ElMessage.error("缺少目标文件夹，无法重命名")
        return
      }
      await updateFolderApi(renamingFolder.value.id, { name })
      ElMessage.success("重命名成功")
    }
    folderDialogVisible.value = false
    await load(true)
  } catch {
    // 拦截器已自动弹错（如重名/父不存在 400）；保留弹窗与已填内容
  } finally {
    folderSubmitting.value = false
  }
}

/** 删除文件夹：后端非空时 400 拒绝，detail 由拦截器统一弹出 */
async function handleDeleteFolder(folder: Cd.FolderNode) {
  try {
    await ElMessageBox.confirm(`确定删除文件夹「${folder.name}」吗？需先清空其中的子文件夹与项目。`, "删除确认", {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消"
    })
  } catch {
    // 用户取消
    return
  }
  try {
    await deleteFolderApi(folder.id)
    ElMessage.success("删除成功")
    // 删除的可能正是当前选中文件夹，重置回根级再刷新
    if (selectedFolderId.value === folder.id) {
      selectedFolderId.value = null
      treeRef.value?.setCurrentKey(0)
    }
    await load(true)
  } catch {
    // 失败列表不刷新，拦截器已弹 detail（如非空 400）
  }
}

// ==================== 项目新建/编辑/删除/详情 ====================

const projectDialogVisible = ref(false)

const projectDialogMode = ref<"create" | "edit">("create")

// 创建时项目归属的文件夹 ID（契约必填；根级无 folder_id）
const projectFolderId = ref(0)

// 编辑时传入的项目数据（脱敏出参）
const editingProject = ref<Cd.ProjectItem | Cd.ProjectDetailData | null>(null)

/** 新建项目：契约要求 folder_id 必填，根级无法创建，需先选中文件夹 */
function openCreateProject() {
  if (selectedFolderId.value === null) {
    ElMessage.warning("项目必须归属某个文件夹，请先在目录树中选中文件夹")
    return
  }
  projectDialogMode.value = "create"
  projectFolderId.value = selectedFolderId.value
  editingProject.value = null
  projectDialogVisible.value = true
}

/** 编辑项目：传入树条目（脱敏）回显非敏感字段 */
function openEditProject(project: Cd.ProjectItem) {
  projectDialogMode.value = "edit"
  editingProject.value = project
  projectDialogVisible.value = true
}

/** 删除项目（级联删除钩子与执行记录），成功后刷新树 */
async function handleDeleteProject(project: Cd.ProjectItem) {
  try {
    await ElMessageBox.confirm(`确定删除项目「${project.name}」吗？其钩子与部署记录将一并删除，不可恢复。`, "删除确认", {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消"
    })
  } catch {
    // 用户取消
    return
  }
  try {
    await deleteProjectApi(project.id)
    ElMessage.success("删除成功")
    await load(true)
  } catch {
    // 失败列表不刷新，拦截器已弹错
  }
}

const router = useRouter()

/** 进入项目详情：详情页路由由 #40 登记为隐藏路由，用 path 跳转，不依赖路由 name */
function goDetail(project: Cd.ProjectItem) {
  router.push(`/projects/${project.id}`)
}

// ==================== 摘要展示 ====================

/** 项目类型徽标文案 */
const PROJECT_TYPE_LABEL: Record<Cd.ProjectItem["project_type"], string> = {
  mono: "单体",
  distributed: "分布式"
}

/** 最近一次部署状态的徽标类型与文案（null=从未部署） */
function deployStatusView(status: Cd.DeployStatus | null): { label: string, tagType: "info" | "warning" | "success" | "danger" } {
  switch (status) {
    case "queued":
      return { label: "排队中", tagType: "info" }
    case "running":
      return { label: "部署中", tagType: "warning" }
    case "success":
      return { label: "部署成功", tagType: "success" }
    case "failed":
      return { label: "部署失败", tagType: "danger" }
    default:
      return { label: "从未部署", tagType: "info" }
  }
}

onMounted(() => load())
</script>

<template>
  <div class="app-container">
    <el-card shadow="never" class="page-card">
      <template #header>
        <div class="toolbar">
          <span>项目目录</span>
          <div class="toolbar-actions">
            <el-radio-group v-model="viewMode" size="small">
              <el-radio-button value="grid">
                网格
              </el-radio-button>
              <el-radio-button value="list">
                列表
              </el-radio-button>
            </el-radio-group>
            <el-button size="small" :loading="loading" @click="load()">
              刷新
            </el-button>
            <el-button size="small" @click="sidebarCollapsed = !sidebarCollapsed">
              {{ sidebarCollapsed ? "展开侧栏" : "折叠侧栏" }}
            </el-button>
          </div>
        </div>
      </template>

      <div class="layout">
        <!-- 左侧常驻目录树（可折叠） -->
        <aside v-show="!sidebarCollapsed" class="sidebar">
          <el-tree
            ref="treeRef"
            :data="treeData"
            node-key="id"
            :props="{ label: 'name', children: 'children' }"
            default-expand-all
            highlight-current
            :expand-on-click-node="false"
            @node-click="handleNodeClick"
            @node-contextmenu="((event: Event, data: Cd.FolderNode) => { event.preventDefault(); openContextMenu(event as MouseEvent, data.id === 0 ? { type: 'blank' } : { type: 'folder', folder: data }) })"
          />
        </aside>

        <!-- 右侧内容区：空白处右键→新建文件夹/新建项目 -->
        <div v-loading="loading" class="content" @contextmenu.prevent="openContextMenu($event, { type: 'blank' })">
          <!-- 子文件夹：两种视图下都保留一行可点击目录 -->
          <div v-if="subFolders.length" class="folder-row">
            <div
              v-for="folder in subFolders"
              :key="folder.id"
              class="folder-chip"
              :class="{ active: folder.id === selectedFolderId }"
              @click="selectFolder(folder.id)"
              @contextmenu.prevent.stop="openContextMenu($event, { type: 'folder', folder })"
            >
              <span class="folder-icon">📁</span>
              <span class="folder-name">{{ folder.name }}</span>
            </div>
          </div>

          <!-- 网格视图 -->
          <div v-if="viewMode === 'grid'" class="card-grid">
            <div
              v-for="project in currentProjects"
              :key="project.id"
              class="project-card"
              @click="goDetail(project)"
              @contextmenu.prevent.stop="openContextMenu($event, { type: 'project', project })"
            >
              <div class="card-title">
                <span class="project-name">{{ project.name }}</span>
                <el-tag size="small" :type="project.project_type === 'mono' ? 'primary' : 'warning'">
                  {{ PROJECT_TYPE_LABEL[project.project_type] }}
                </el-tag>
                <el-tag v-if="project.is_private" size="small" type="danger">
                  私有
                </el-tag>
              </div>
              <div class="tag-row">
                <el-tag v-for="(value, key) in project.tech_stack" :key="key" size="small" type="info">
                  {{ key }}: {{ value }}
                </el-tag>
              </div>
              <div class="card-footer">
                <span class="hook-count">钩子 {{ project.summary.hooks_count }}</span>
                <el-tag size="small" :type="deployStatusView(project.summary.last_deploy_status).tagType">
                  {{ deployStatusView(project.summary.last_deploy_status).label }}
                </el-tag>
                <span v-if="project.summary.last_deploy_at" class="deploy-time">{{ project.summary.last_deploy_at }}</span>
              </div>
            </div>
          </div>

          <!-- 列表视图 -->
          <el-table
            v-else
            :data="currentProjects"
            border
            @row-contextmenu="((row: Cd.ProjectItem, _column: unknown, event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); openContextMenu(event, { type: 'project', project: row }) })"
          >
            <el-table-column prop="name" label="项目名称" min-width="160">
              <template #default="{ row }">
                <el-link type="primary" @click="goDetail(row as Cd.ProjectItem)">
                  {{ (row as Cd.ProjectItem).name }}
                </el-link>
              </template>
            </el-table-column>
            <el-table-column label="类型" width="90">
              <template #default="{ row }">
                <el-tag size="small" :type="(row as Cd.ProjectItem).project_type === 'mono' ? 'primary' : 'warning'">
                  {{ PROJECT_TYPE_LABEL[(row as Cd.ProjectItem).project_type] }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="技术栈" min-width="200">
              <template #default="{ row }">
                <el-tag
                  v-for="(value, key) in (row as Cd.ProjectItem).tech_stack"
                  :key="key"
                  size="small"
                  type="info"
                  class="mr8"
                >
                  {{ key }}: {{ value }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="私有" width="70">
              <template #default="{ row }">
                <el-tag v-if="(row as Cd.ProjectItem).is_private" size="small" type="danger">
                  私有
                </el-tag>
                <span v-else>—</span>
              </template>
            </el-table-column>
            <el-table-column label="钩子数" width="80">
              <template #default="{ row }">
                {{ (row as Cd.ProjectItem).summary.hooks_count }}
              </template>
            </el-table-column>
            <el-table-column label="最近部署" min-width="170">
              <template #default="{ row }">
                <el-tag size="small" :type="deployStatusView((row as Cd.ProjectItem).summary.last_deploy_status).tagType">
                  {{ deployStatusView((row as Cd.ProjectItem).summary.last_deploy_status).label }}
                </el-tag>
                <span v-if="(row as Cd.ProjectItem).summary.last_deploy_at" class="deploy-time">
                  {{ (row as Cd.ProjectItem).summary.last_deploy_at }}
                </span>
              </template>
            </el-table-column>
          </el-table>

          <el-empty v-if="!loading && !subFolders.length && !currentProjects.length" description="当前文件夹为空，右键可新建文件夹或项目" />
        </div>
      </div>
    </el-card>

    <!-- 自绘右键菜单：遮罩层负责关闭，菜单本体定位于鼠标位置 -->
    <div v-if="contextVisible" class="context-mask" @click="contextVisible = false" @contextmenu.prevent="contextVisible = false" />
    <div
      v-if="contextVisible"
      class="context-menu"
      :style="{ left: `${contextX}px`, top: `${contextY}px` }"
    >
      <div
        v-for="item in menuItems"
        :key="item.label"
        class="context-item"
        @click="handleMenuClick(item)"
      >
        {{ item.label }}
      </div>
    </div>

    <!-- 新建/重命名文件夹 -->
    <el-dialog v-model="folderDialogVisible" :title="folderDialogTitle" width="420px" destroy-on-close>
      <el-form ref="folderFormRef" :model="folderForm" :rules="folderFormRules" label-width="80px">
        <el-form-item label="名称" prop="name">
          <el-input v-model="folderForm.name" :maxlength="64" placeholder="文件夹名称" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="folderDialogVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="folderSubmitting" @click="submitFolder">
          确定
        </el-button>
      </template>
    </el-dialog>

    <!-- 创建/编辑项目弹窗（本张挂载，@success 刷新树） -->
    <ProjectDialog
      v-model="projectDialogVisible"
      :mode="projectDialogMode"
      :folder-id="projectFolderId"
      :project="editingProject"
      @success="load(true)"
    />
  </div>
</template>

<style lang="scss" scoped>
.page-card {
  .toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    .toolbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
  }
}

.layout {
  display: flex;
  gap: 16px;
  min-height: 400px;
}

.sidebar {
  width: 220px;
  flex-shrink: 0;
  border-right: 1px solid var(--el-border-color-lighter);
  padding-right: 12px;
}

.content {
  flex: 1;
  min-width: 0;
}

.folder-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;

  .folder-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border: 1px solid var(--el-border-color);
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;

    &:hover,
    &.active {
      border-color: var(--el-color-primary);
      color: var(--el-color-primary);
    }

    .folder-icon {
      font-size: 14px;
    }
  }
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;

  .project-card {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    padding: 12px;
    cursor: pointer;
    transition: box-shadow 0.2s;

    &:hover {
      box-shadow: var(--el-box-shadow-light);
    }

    .card-title {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 8px;

      .project-name {
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    .tag-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 10px;
    }

    .card-footer {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: var(--el-text-color-secondary);

      .deploy-time {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  }
}

.mr8 {
  margin-right: 6px;
}

.deploy-time {
  margin-left: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.context-mask {
  position: fixed;
  inset: 0;
  z-index: 2999;
}

.context-menu {
  position: fixed;
  z-index: 3000;
  min-width: 120px;
  background: var(--el-bg-color-overlay);
  border: 1px solid var(--el-border-color-light);
  border-radius: 4px;
  box-shadow: var(--el-box-shadow-light);
  padding: 4px 0;

  .context-item {
    padding: 6px 16px;
    font-size: 13px;
    cursor: pointer;

    &:hover {
      background: var(--el-fill-color-light);
      color: var(--el-color-primary);
    }
  }
}
</style>
