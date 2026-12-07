<script lang="ts" setup>
import type * as Cd from "@@/apis/cd/type"
import { createFolderApi, deleteFolderApi, deleteProjectApi, getTreeApi, updateFolderApi } from "@@/apis/cd"
import { useDevice } from "@@/composables/useDevice"
import { CacheKey } from "@@/constants/cache-key"
import { FolderOpened, Grid, List } from "@element-plus/icons-vue"
import ProjectContextMenu from "./components/ProjectContextMenu.vue"
import ProjectDialog from "./components/ProjectDialog.vue"
import ProjectDirTree from "./components/ProjectDirTree.vue"
import ProjectEntry from "./components/ProjectEntry.vue"
import ProjectFolderDialog from "./components/ProjectFolderDialog.vue"

/**
 * 项目目录页（文件管理器风格：左侧内容区 + 右侧常驻目录树）
 * - 入口：/projects（菜单与路由由 Orchestrator 在验收后登记，本页不改路由表）
 * - 数据：GET /v1/cd/tree 一次拉取文件夹树与项目，本地做目录过滤；文件夹/项目 CRUD 后静默刷新
 * - 交互：右侧树选文件夹过滤内容区；网格/列表切换与树折叠状态持久化到 localStorage
 * - 右键：自定义浮层，空白处新建文件夹/项目，文件夹可重命名/删除/新建项目，项目可编辑/删除/进详情
 * - 移动端（<992px）：右侧常驻树改为「文件夹抽屉 + 面包屑」，内容区单列；无右键，
 *   文件夹/项目条目改用「更多操作」下拉，文件夹名称弹窗与项目弹窗全屏
 * - 失败态：首次加载失败展示「加载失败 + 重试」并清空数据；操作后的静默刷新失败保留旧数据
 */
const router = useRouter()

// 移动端判定与 useResize 共用同一断点（<992px），桌面端分支保持原样
const { isMobile } = useDevice()

// #region 数据加载

const loading = ref(false)

const failed = ref(false)

/** 目录树数据（文件夹树 + 项目列表） */
const tree = ref<Cd.GetTreeResponseData>({ folders: [], projects: [] })

/** 拉取目录树；silent=true 用于操作成功后的静默刷新（不显示 loading，失败保留旧数据） */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    tree.value = await getTreeApi()
    failed.value = false
    syncSelection()
    openEditFromQuery()
  } catch {
    // 拦截器已自动弹错；非静默失败清空数据并进失败态，静默刷新保留旧数据
    if (!silent) {
      tree.value = { folders: [], projects: [] }
      failed.value = true
    }
  } finally {
    if (!silent) {
      loading.value = false
    }
  }
}

// #endregion

// #region 视图偏好持久化（网格/列表、树折叠状态）

/** 视图模式初始化：只接受已存过的合法值，其余回退网格 */
function readViewMode(): "grid" | "list" {
  return localStorage.getItem(CacheKey.PROJECT_DIR_VIEW_MODE) === "list" ? "list" : "grid"
}

/** 树折叠状态初始化：存的是已折叠文件夹 ID 数组，解析失败按全部展开 */
function readCollapsedIds(): number[] {
  const raw = localStorage.getItem(CacheKey.PROJECT_DIR_TREE_STATE)
  if (!raw) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === "number") : []
  } catch {
    return []
  }
}

const viewMode = ref<"grid" | "list">(readViewMode())

const collapsedIds = ref<number[]>(readCollapsedIds())

watch(viewMode, mode => localStorage.setItem(CacheKey.PROJECT_DIR_VIEW_MODE, mode))

watch(collapsedIds, ids => localStorage.setItem(CacheKey.PROJECT_DIR_TREE_STATE, JSON.stringify(ids)), { deep: true })

/** 展开/折叠文件夹：折叠用「已折叠」记录，默认展开符合首次进入预期 */
function toggleFolder(id: number) {
  const index = collapsedIds.value.indexOf(id)
  if (index >= 0) {
    collapsedIds.value.splice(index, 1)
  } else {
    collapsedIds.value.push(id)
  }
}

/** 展开指定文件夹：在折叠的文件夹下新建子项后，保证新节点可见 */
function expandFolder(id: number) {
  const index = collapsedIds.value.indexOf(id)
  if (index >= 0) {
    collapsedIds.value.splice(index, 1)
  }
}

// #endregion

// #region 当前目录与过滤

/** 当前选中的文件夹 ID（null=全部/根目录） */
const selectedFolderId = ref<number | null>(null)

/** 文件夹 id → 节点（过滤、面包屑、选中校验共用） */
const folderMap = computed(() => {
  const map = new Map<number, Cd.FolderNode>()
  const walk = (nodes: Cd.FolderNode[]) => {
    for (const node of nodes) {
      map.set(node.id, node)
      walk(node.children ?? [])
    }
  }
  walk(tree.value.folders)
  return map
})

/** 当前文件夹节点（选中项已不存在时为 null） */
const currentFolder = computed(() => (selectedFolderId.value === null ? null : folderMap.value.get(selectedFolderId.value) ?? null))

/** 当前目录路径（根 → 当前）：沿 parent_id 上溯，防止脏数据成环 */
const folderPath = computed(() => {
  const path: Cd.FolderNode[] = []
  const visited = new Set<number>()
  let node = currentFolder.value
  while (node && !visited.has(node.id)) {
    visited.add(node.id)
    path.unshift(node)
    node = node.parent_id === null ? null : folderMap.value.get(node.parent_id) ?? null
  }
  return path
})

/** 当前目录面包屑文案（桌面端标题）：层级用「 / 」连接，根目录显示「全部项目」 */
const directoryTitle = computed(() => (folderPath.value.length ? folderPath.value.map(node => node.name).join(" / ") : "全部项目"))

/** 当前文件夹及其所有后代的 ID 集合（选中文件夹时只展示这些目录下的项目） */
const descendantFolderIds = computed(() => {
  const ids = new Set<number>()
  const root = currentFolder.value
  if (!root) {
    return ids
  }
  const walk = (node: Cd.FolderNode) => {
    ids.add(node.id)
    for (const child of node.children ?? []) {
      walk(child)
    }
  }
  walk(root)
  return ids
})

const visibleProjects = computed(() => {
  if (selectedFolderId.value === null) {
    return tree.value.projects
  }
  return tree.value.projects.filter(project => descendantFolderIds.value.has(project.folder_id))
})

/** 刷新后若选中文件夹已被删除，回退到「全部」，避免内容区一直空白 */
function syncSelection() {
  if (selectedFolderId.value !== null && !folderMap.value.has(selectedFolderId.value)) {
    selectedFolderId.value = null
  }
}

/** 空态文案：整棵目录为空时提示新建入口（桌面右键 / 移动端顶部按钮） */
const emptyText = computed(() => {
  if (!tree.value.folders.length && !tree.value.projects.length) {
    return isMobile.value ? "暂无文件夹与项目，可点击右上角「新建」创建" : "暂无文件夹与项目，可在空白处右键新建文件夹"
  }
  return "当前目录暂无项目"
})

// #endregion

// #region 右键菜单

/** 右键目标：空白处 / 文件夹节点 / 项目节点 */
interface MenuTarget {
  /** 目标类型 */
  kind: "blank" | "folder" | "project"
  /** 文件夹目标 */
  folder?: Cd.FolderNode
  /** 项目目标 */
  project?: Cd.ProjectItem
}

/** 菜单项结构（与 ProjectContextMenu 的 props 对齐） */
interface MenuOption {
  command: string
  label: string
  danger?: boolean
  divided?: boolean
}

const MENU_WIDTH = 164

const menuVisible = ref(false)

const menuX = ref(0)

const menuY = ref(0)

const menuTarget = ref<MenuTarget>({ kind: "blank" })

/** 按右键目标生成可用动作 */
const menuOptions = computed<MenuOption[]>(() => {
  if (menuTarget.value.kind === "folder") {
    return [
      { command: "rename-folder", label: "重命名" },
      { command: "create-subfolder", label: "新建子文件夹" },
      { command: "delete-folder", label: "删除", danger: true },
      { command: "create-project-in-folder", label: "在此新建项目", divided: true }
    ]
  }
  if (menuTarget.value.kind === "project") {
    return [
      { command: "open-project", label: "进入详情" },
      { command: "edit-project", label: "编辑" },
      { command: "delete-project", label: "删除", danger: true, divided: true }
    ]
  }
  return [
    { command: "create-folder", label: "新建文件夹" },
    { command: "create-project", label: "新建项目" }
  ]
})

/** 打开菜单：记录目标并把坐标限制在视口内，避免菜单被裁切；移动端统一不弹浮层 */
function openMenu(target: MenuTarget, x: number, y: number) {
  if (isMobile.value) {
    return
  }
  menuTarget.value = target
  const estimatedHeight = menuOptions.value.length * 32 + 12
  menuX.value = Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8))
  menuY.value = Math.max(8, Math.min(y, window.innerHeight - estimatedHeight - 8))
  menuVisible.value = true
}

function closeMenu() {
  menuVisible.value = false
}

/** 点击空白（window click）、滚动（捕获阶段覆盖内部滚动区）、Esc 均关闭菜单 */
function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    closeMenu()
  }
}

onMounted(() => {
  load()
  window.addEventListener("click", closeMenu)
  window.addEventListener("scroll", closeMenu, true)
  window.addEventListener("resize", closeMenu)
  window.addEventListener("keydown", onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener("click", closeMenu)
  window.removeEventListener("scroll", closeMenu, true)
  window.removeEventListener("resize", closeMenu)
  window.removeEventListener("keydown", onKeydown)
})

// 路由切换时收起菜单（从项目节点跳详情前也会主动关闭）
watch(() => router.currentRoute.value.path, closeMenu)

// #region 移动端抽屉与条目「更多操作」

/** 移动端文件夹抽屉可见性（桌面端不使用） */
const drawerVisible = ref(false)

/** 打开移动端文件夹抽屉 */
function openDrawer() {
  drawerVisible.value = true
}

/** 从抽屉选择文件夹：选中后收起抽屉，回到内容区 */
function onSelectFolder(id: number | null) {
  selectedFolderId.value = id
  if (isMobile.value) {
    drawerVisible.value = false
  }
}

/** 移动端项目条目的「更多操作」：复用右键菜单命令分派，保证两端动作一致 */
function onProjectAction(project: Cd.ProjectItem, command: unknown) {
  menuTarget.value = { kind: "project", project }
  handleMenuSelect(String(command))
}

/** 移动端文件夹条目的「更多操作」：抽屉内完成重命名/删除/新建项目 */
function onFolderAction(payload: { folder?: Cd.FolderNode, project?: Cd.ProjectItem, command: string }) {
  drawerVisible.value = false
  if (payload.folder) {
    menuTarget.value = { kind: "folder", folder: payload.folder }
  } else if (payload.project) {
    menuTarget.value = { kind: "project", project: payload.project }
  }
  handleMenuSelect(payload.command)
}

/** 移动端顶部「新建」下拉：新建文件夹/新建项目与桌面右键空白处一致 */
function onMobileCreate(command: unknown) {
  handleMenuSelect(String(command))
}

// #endregion

function onOpenProject(project: Cd.ProjectItem) {
  if (isMobile.value) {
    drawerVisible.value = false
  }
  openProjectDetail(project)
}

function onFolderMenu(payload: { folder: Cd.FolderNode, x: number, y: number }) {
  // 移动端无右键：忽略树节点右键，统一走行内「更多操作」下拉
  if (isMobile.value) {
    return
  }
  openMenu({ kind: "folder", folder: payload.folder }, payload.x, payload.y)
}

function onProjectMenu(payload: { project: Cd.ProjectItem, x: number, y: number }) {
  if (isMobile.value) {
    return
  }
  openMenu({ kind: "project", project: payload.project }, payload.x, payload.y)
}

function onBlankMenu(payload: { x: number, y: number }) {
  if (isMobile.value) {
    return
  }
  openMenu({ kind: "blank" }, payload.x, payload.y)
}

/** 内容区空白处右键：与树空白处一致，按当前选中文件夹新建；移动端不弹菜单 */
function onContentContextMenu(event: MouseEvent) {
  if (isMobile.value) {
    return
  }
  openMenu({ kind: "blank" }, event.clientX, event.clientY)
}

function openProjectDetail(project: Cd.ProjectItem) {
  closeMenu()
  router.push(`/projects/${project.id}`)
}

// #endregion

// #region 创建/编辑项目弹窗

const dialogVisible = ref(false)

const dialogMode = ref<"create" | "edit">("create")

/** 新建时项目归属的文件夹（无选中时为 0，弹窗内会再次提示） */
const dialogFolderId = ref(0)

/** 编辑中的项目（创建时为 null） */
const dialogProject = ref<Cd.ProjectItem | null>(null)

/** 打开新建项目：未选文件夹时提示先选择（契约要求项目必须归属文件夹） */
function openCreateProject(folderId: number | null) {
  if (!folderId) {
    ElMessage.warning(isMobile.value ? "请先通过「选择目录」选择文件夹" : "请先在右侧目录树选择文件夹")
    return
  }
  expandFolder(folderId)
  dialogMode.value = "create"
  dialogProject.value = null
  dialogFolderId.value = folderId
  dialogVisible.value = true
}

/** 打开编辑项目：复用目录树条目（脱敏数据，弹窗内密码/密钥留空=不修改） */
function openEditProject(project: Cd.ProjectItem) {
  dialogMode.value = "edit"
  dialogProject.value = project
  dialogFolderId.value = project.folder_id
  dialogVisible.value = true
}

/**
 * 从其它页面跳转绑定仓库：/projects?editProject=<id> 自动打开该项目编辑弹窗
 * 打开后清掉 query，避免刷新或返回时重复弹窗
 */
function openEditFromQuery() {
  const currentRoute = router.currentRoute.value
  const query = currentRoute.query ?? {}
  const raw = query.editProject
  const id = Number(Array.isArray(raw) ? raw[0] : raw)
  if (!Number.isInteger(id) || id <= 0) {
    return
  }
  const project = tree.value.projects.find(item => item.id === id)
  if (!project) {
    return
  }
  openEditProject(project)
  const rest = { ...query }
  delete rest.editProject
  router.replace({ query: rest })
}

/** 弹窗提交成功：静默刷新目录树（失败保留旧数据） */
function onDialogSuccess() {
  load(true)
}

// #endregion

// #region 文件夹与项目的右键动作

/** 新建文件夹到指定父级；parentId 省略时取当前选中文件夹，null=根级 */
async function createFolder(name: string, parentId: number | null = selectedFolderId.value) {
  try {
    await createFolderApi({ name, parent_id: parentId })
    if (parentId !== null) {
      expandFolder(parentId)
    }
    ElMessage.success("创建文件夹成功")
    await load(true)
  } catch {
    // 拦截器已弹错（重名、父文件夹不存在等），保留当前视图
  }
}

/** 重命名文件夹：名称未变化时直接跳过，避免无意义请求 */
async function renameFolder(folder: Cd.FolderNode, name: string) {
  if (name === folder.name) {
    return
  }
  try {
    await updateFolderApi(folder.id, { name })
    ElMessage.success("重命名成功")
    await load(true)
  } catch {
    // 拦截器已弹错（重名等）
  }
}

// 移动端全屏命名弹窗：桌面端仍用 ElMessageBox.prompt，保持原交互
const folderDialogVisible = ref(false)

const folderDialogMode = ref<"create" | "rename">("create")

const folderDialogName = ref("")

/** 重命名目标（新建时为 null） */
const folderDialogTarget = ref<Cd.FolderNode | null>(null)

/** 新建文件夹的父级（null=根级；右键「新建子文件夹」时为目标文件夹 ID） */
const folderParentId = ref<number | null>(null)

/** 新建文件夹：移动端打开全屏弹窗，桌面端沿用 prompt */
function promptCreateFolder() {
  folderParentId.value = selectedFolderId.value
  openFolderCreateDialog()
}

/** 在指定文件夹下新建子文件夹：记住右键目标，创建后展开父级 */
function promptCreateSubfolder(folder: Cd.FolderNode) {
  folderParentId.value = folder.id
  openFolderCreateDialog()
}

/** 打开文件夹命名弹窗（桌面 prompt / 移动端全屏），确认时按 folderParentId 创建 */
function openFolderCreateDialog() {
  if (isMobile.value) {
    folderDialogMode.value = "create"
    folderDialogName.value = ""
    folderDialogTarget.value = null
    folderDialogVisible.value = true
    return
  }
  ElMessageBox.prompt("请输入文件夹名称", "新建文件夹", {
    confirmButtonText: "确定",
    cancelButtonText: "取消",
    inputPlaceholder: "如：平台服务",
    inputValidator: (value: string) => (value && value.trim() ? true : "文件夹名称不能为空")
  }).then(({ value }) => {
    const name = (value ?? "").trim()
    if (!name) {
      return
    }
    createFolder(name, folderParentId.value)
  }).catch(() => {})
}

/** 重命名文件夹：移动端打开全屏弹窗，桌面端沿用 prompt */
function promptRenameFolder(folder: Cd.FolderNode) {
  if (isMobile.value) {
    folderDialogMode.value = "rename"
    folderDialogName.value = folder.name
    folderDialogTarget.value = folder
    folderDialogVisible.value = true
    return
  }
  ElMessageBox.prompt("请输入新的文件夹名称", "重命名文件夹", {
    confirmButtonText: "确定",
    cancelButtonText: "取消",
    inputValue: folder.name,
    inputValidator: (value: string) => (value && value.trim() ? true : "文件夹名称不能为空")
  }).then(({ value }) => {
    const name = (value ?? "").trim()
    if (!name) {
      return
    }
    renameFolder(folder, name)
  }).catch(() => {})
}

/** 全屏命名弹窗确认：按模式分派到创建/重命名 */
function onFolderDialogConfirm(name: string) {
  if (folderDialogMode.value === "create") {
    createFolder(name, folderParentId.value)
    return
  }
  if (folderDialogTarget.value) {
    renameFolder(folderDialogTarget.value, name)
  }
}

/** 删除文件夹：非空由后端 400 提示（需先清空子文件夹与项目） */
function confirmDeleteFolder(folder: Cd.FolderNode) {
  ElMessageBox.confirm(`确定删除文件夹「${folder.name}」？非空文件夹需先清空子文件夹与项目。`, "删除文件夹", {
    type: "warning",
    confirmButtonText: "删除",
    cancelButtonText: "取消"
  }).then(async () => {
    try {
      await deleteFolderApi(folder.id)
      ElMessage.success("已删除文件夹")
      if (selectedFolderId.value === folder.id) {
        selectedFolderId.value = null
      }
      await load(true)
    } catch {
      // 拦截器已弹错（非空 400 / 404）
    }
  }).catch(() => {})
}

/** 删除项目：输入项目名确认，与后端一致会先销毁盒子并全量清理关联数据，成功后刷新 */
function confirmDeleteProject(project: Cd.ProjectItem) {
  const expectName = project.name
  ElMessageBox.prompt(`将销毁盒子并清理关联数据，不可恢复。请输入项目名「${expectName}」确认删除。`, "删除项目", {
    type: "warning",
    confirmButtonText: "删除",
    cancelButtonText: "取消",
    inputPlaceholder: expectName,
    inputValidator: (value: string) => (value === expectName ? true : `项目名不一致，请输入「${expectName}」`)
  }).then(async ({ value }) => {
    // 兜底校验：输入与项目名不一致时不执行删除
    if ((value ?? "") !== expectName) {
      ElMessage.warning("项目名不一致，已取消删除")
      return
    }
    try {
      await deleteProjectApi(project.id)
      ElMessage.success("已删除项目")
      await load(true)
    } catch {
      // 拦截器已弹错（盒子销毁失败 / 404 / 403）
    }
  }).catch(() => {})
}

/** 菜单命令分派：先收起菜单再执行，避免弹窗与浮层叠加 */
function handleMenuSelect(command: string) {
  const target = menuTarget.value
  closeMenu()
  switch (command) {
    case "create-folder":
      promptCreateFolder()
      break
    case "create-project":
      openCreateProject(selectedFolderId.value)
      break
    case "rename-folder":
      if (target.folder) {
        promptRenameFolder(target.folder)
      }
      break
    case "create-subfolder":
      if (target.folder) {
        promptCreateSubfolder(target.folder)
      }
      break
    case "delete-folder":
      if (target.folder) {
        confirmDeleteFolder(target.folder)
      }
      break
    case "create-project-in-folder":
      if (target.folder) {
        openCreateProject(target.folder.id)
      }
      break
    case "open-project":
      if (target.project) {
        openProjectDetail(target.project)
      }
      break
    case "edit-project":
      if (target.project) {
        openEditProject(target.project)
      }
      break
    case "delete-project":
      if (target.project) {
        confirmDeleteProject(target.project)
      }
      break
  }
}

// #endregion
</script>

<template>
  <div class="app-container project-dir-page">
    <el-card v-loading="loading" class="page-card" shadow="never">
      <template #header>
        <div class="page-header">
          <div class="page-title">
            <span>项目目录</span>
            <span v-if="!isMobile" class="page-tip">右侧目录树选择文件夹，右键可新建 / 编辑 / 删除</span>
          </div>
          <div class="header-actions">
            <!-- 移动端无右键：顶部「新建」下拉承担新建文件夹/项目入口 -->
            <el-dropdown v-if="isMobile" trigger="click" placement="bottom-end" @command="onMobileCreate">
              <el-button size="small" type="primary">
                新建
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="create-folder">
                    新建文件夹
                  </el-dropdown-item>
                  <el-dropdown-item command="create-project">
                    新建项目
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-button size="small" :loading="loading" @click="load()">
              刷新
            </el-button>
          </div>
        </div>
      </template>

      <div class="dir-layout">
        <!-- 左侧内容区：网格/列表切换 + 当前目录过滤结果 -->
        <section class="content-area" @contextmenu.prevent="onContentContextMenu">
          <div class="content-header">
            <!-- 移动端：面包屑显示当前目录，点击祖先层级可直接切换 -->
            <div v-if="isMobile" class="dir-info mobile">
              <el-breadcrumb class="dir-breadcrumb" separator="/">
                <el-breadcrumb-item>
                  <span class="crumb-link" @click="onSelectFolder(null)">全部项目</span>
                </el-breadcrumb-item>
                <el-breadcrumb-item v-for="(node, index) in folderPath" :key="node.id">
                  <span v-if="index === folderPath.length - 1" class="crumb-current">{{ node.name }}</span>
                  <span v-else class="crumb-link" @click="onSelectFolder(node.id)">{{ node.name }}</span>
                </el-breadcrumb-item>
              </el-breadcrumb>
              <span class="dir-count">{{ visibleProjects.length }} 个项目</span>
            </div>
            <div v-else class="dir-info">
              <span class="dir-name" :title="directoryTitle">{{ directoryTitle }}</span>
              <span class="dir-count">{{ visibleProjects.length }} 个项目</span>
            </div>
            <div class="content-actions">
              <el-button v-if="isMobile" size="small" @click="openDrawer">
                <el-icon><FolderOpened /></el-icon>
                选择目录
              </el-button>
              <el-radio-group v-model="viewMode" size="small">
                <el-radio-button value="grid">
                  <el-icon><Grid /></el-icon>
                  网格
                </el-radio-button>
                <el-radio-button value="list">
                  <el-icon><List /></el-icon>
                  列表
                </el-radio-button>
              </el-radio-group>
            </div>
          </div>

          <div class="content-body">
            <el-result v-if="failed" icon="error" title="加载失败" sub-title="项目目录加载失败，请检查网络后重试">
              <template #extra>
                <el-button type="primary" @click="load()">
                  重试
                </el-button>
              </template>
            </el-result>
            <el-empty v-else-if="!visibleProjects.length" :description="emptyText" />
            <div v-else-if="viewMode === 'grid'" class="project-grid">
              <ProjectEntry
                v-for="project in visibleProjects"
                :key="project.id"
                :project="project"
                layout="card"
                :show-actions="isMobile"
                @open="onOpenProject(project)"
                @action="command => onProjectAction(project, command)"
                @contextmenu="onProjectMenu"
              />
            </div>
            <div v-else class="project-list">
              <ProjectEntry
                v-for="project in visibleProjects"
                :key="project.id"
                :project="project"
                layout="row"
                :show-actions="isMobile"
                @open="onOpenProject(project)"
                @action="command => onProjectAction(project, command)"
                @contextmenu="onProjectMenu"
              />
            </div>
          </div>
        </section>

        <!-- 右侧常驻目录树（桌面端） -->
        <aside v-if="!isMobile" class="tree-panel">
          <ProjectDirTree
            :folders="tree.folders"
            :projects="tree.projects"
            :selected-folder-id="selectedFolderId"
            :collapsed-ids="collapsedIds"
            :failed="failed"
            @select-folder="onSelectFolder"
            @open-project="onOpenProject"
            @toggle-folder="toggleFolder"
            @folder-menu="onFolderMenu"
            @project-menu="onProjectMenu"
            @blank-menu="onBlankMenu"
            @retry="load()"
          />
        </aside>
      </div>
    </el-card>

    <!-- 移动端文件夹抽屉：复用目录树组件，行内「更多操作」代替右键 -->
    <el-drawer
      v-if="isMobile"
      v-model="drawerVisible"
      title="选择目录"
      direction="rtl"
      size="82%"
      body-class="dir-drawer-body"
    >
      <ProjectDirTree
        :folders="tree.folders"
        :projects="tree.projects"
        :selected-folder-id="selectedFolderId"
        :collapsed-ids="collapsedIds"
        :failed="failed"
        :show-actions="true"
        :show-header="false"
        @select-folder="onSelectFolder"
        @open-project="onOpenProject"
        @toggle-folder="toggleFolder"
        @row-action="onFolderAction"
        @retry="load()"
      />
    </el-drawer>

    <!-- 自定义右键浮层 -->
    <ProjectContextMenu
      :visible="menuVisible"
      :x="menuX"
      :y="menuY"
      :options="menuOptions"
      @select="handleMenuSelect"
    />

    <!-- 创建/编辑项目弹窗（既有组件，只读复用；移动端由组件内部全屏） -->
    <ProjectDialog
      v-model="dialogVisible"
      :mode="dialogMode"
      :folder-id="dialogFolderId"
      :project="dialogProject"
      @success="onDialogSuccess"
    />

    <!-- 移动端文件夹命名弹窗（新建/重命名，全屏） -->
    <ProjectFolderDialog
      v-if="isMobile"
      v-model="folderDialogVisible"
      :mode="folderDialogMode"
      :initial-name="folderDialogName"
      @confirm="onFolderDialogConfirm"
    />
  </div>
</template>

<style lang="scss" scoped>
.project-dir-page {
  height: calc(100vh - var(--v3-header-height) - 40px);
  min-height: 520px;
}
.page-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  :deep(.el-card__header) {
    flex-shrink: 0;
  }
  :deep(.el-card__body) {
    display: flex;
    flex: 1;
    min-height: 0;
    padding: 0;
  }
}
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.header-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 8px;
}
.page-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-weight: 600;
}
.page-tip {
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}
.dir-layout {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.content-area {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  padding: 16px;
  overflow: hidden;
}
.content-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  gap: 12px;
  margin-bottom: 12px;
}
.dir-info {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.dir-info.mobile {
  align-items: center;
  flex: 1;
  overflow: hidden;
}
.dir-breadcrumb {
  min-width: 0;
  overflow: hidden;
  font-size: 13px;
  white-space: nowrap;
  :deep(.el-breadcrumb__inner) {
    font-weight: 400;
  }
  :deep(.el-breadcrumb__item) {
    float: none;
    display: inline-flex;
  }
}
.crumb-link {
  color: var(--el-text-color-regular);
  cursor: pointer;
}
.crumb-current {
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.content-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 8px;
}
.dir-name {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dir-count {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.content-body {
  flex: 1;
  min-height: 0;
  padding-right: 4px;
  overflow-y: auto;
}
.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}
.project-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tree-panel {
  display: flex;
  flex-shrink: 0;
  width: 280px;
  min-height: 0;
  border-left: 1px solid var(--el-border-color-light);
}

// 抽屉内容区：去掉默认内边距，交给目录树自身滚动
:global(.dir-drawer-body) {
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}

// 移动端（<992px，与 useResize 断点一致）：抽屉 + 面包屑、内容单列
@media (max-width: 991px) {
  .project-dir-page {
    height: auto;
    min-height: 0;
  }
  .page-card {
    :deep(.el-card__body) {
      display: block;
      min-height: 0;
    }
  }
  .page-header {
    flex-wrap: wrap;
  }
  .page-title {
    font-size: 16px;
  }
  // 标题旁说明在窄屏会把标题挤成多行，移动端隐藏
  .page-tip {
    display: none;
  }
  .header-actions :deep(.el-button),
  .content-actions :deep(.el-button) {
    min-height: 44px;
  }
  .dir-layout {
    display: block;
  }
  .content-area {
    padding: 12px;
    overflow: visible;
  }
  .content-header {
    flex-wrap: wrap;
    margin-bottom: 10px;
  }
  // 面包屑独占一行，操作按钮换行到下一行，避免互相挤压被裁切
  .dir-info.mobile {
    flex-basis: 100%;
    width: 100%;
  }
  .content-body {
    overflow: visible;
  }
  // 网格卡片：窄屏 1 列，宽屏（≥600px）2 列
  .project-grid {
    grid-template-columns: 1fr;
  }
  .project-list {
    gap: 10px;
  }
}

@media (min-width: 600px) and (max-width: 991px) {
  .project-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
