<script lang="ts" setup>
import type * as Cd from "@@/apis/cd/type"
import { ArrowRight, Document, Files, Folder, FolderOpened, MoreFilled } from "@element-plus/icons-vue"

/**
 * 项目目录页目录树（桌面常驻右栏 / 移动端文件夹抽屉共用）
 * - 入口：src/pages/projects/index.vue 右侧面板；移动端作为 el-drawer 内容复用同一份树能力
 * - 交互：点击文件夹选中（null=全部）并过滤左侧内容；点击箭头展开/折叠；点击项目 emit("open-project")
 * - 右键：文件夹 / 项目分别 emit 带坐标的菜单事件，空白区域 emit("blank-menu")，菜单本身由目录页渲染
 * - 更多操作（移动端）：showActions 时每行右侧显示下拉按钮，emit("row-action")，动作与桌面右键一致
 * - 失败态：接口失败时展示「加载失败 + 重试」，重试由目录页统一重新拉取
 */
const props = withDefaults(defineProps<{
  /** 文件夹树（children 递归） */
  folders: Cd.FolderNode[]
  /** 项目列表（按 folder_id 挂到对应文件夹下） */
  projects: Cd.ProjectItem[]
  /** 当前选中的文件夹（null=全部/根目录） */
  selectedFolderId: number | null
  /** 已折叠的文件夹 ID（持久化在 localStorage） */
  collapsedIds: number[]
  /** 接口是否加载失败 */
  failed: boolean
  /** 是否显示行内「更多操作」下拉（移动端无右键时开启） */
  showActions?: boolean
  /** 是否显示顶部「目录」标题（抽屉自带标题时关闭） */
  showHeader?: boolean
}>(), {
  showActions: false,
  showHeader: true
})

const emit = defineEmits<{
  /** 选中文件夹（null=全部） */
  selectFolder: [id: number | null]
  /** 打开项目详情 */
  openProject: [project: Cd.ProjectItem]
  /** 展开/折叠文件夹 */
  toggleFolder: [id: number]
  /** 文件夹节点右键 */
  folderMenu: [payload: { folder: Cd.FolderNode, x: number, y: number }]
  /** 项目节点右键 */
  projectMenu: [payload: { project: Cd.ProjectItem, x: number, y: number }]
  /** 空白区域右键 */
  blankMenu: [payload: { x: number, y: number }]
  /** 行内「更多操作」选中的命令（移动端） */
  rowAction: [payload: { folder?: Cd.FolderNode, project?: Cd.ProjectItem, command: string }]
  /** 加载失败后重试 */
  retry: []
}>()

/** 打平后的树行：按展开状态决定是否输出子文件夹与项目，便于单层渲染 */
interface TreeRow {
  /** 唯一 key（folder-1 / project-1） */
  key: string
  /** 行类型 */
  kind: "folder" | "project"
  /** 层级（用于缩进） */
  depth: number
  /** 文件夹行携带的节点 */
  folder?: Cd.FolderNode
  /** 项目行携带的条目 */
  project?: Cd.ProjectItem
  /** 文件夹行是否展开 */
  expanded?: boolean
  /** 文件夹行是否还有子项（无子项时箭头占位隐藏） */
  hasChildren?: boolean
}

/** 按「文件夹 → 子文件夹 → 项目」顺序打平，折叠的文件夹不输出其后代 */
const rows = computed<TreeRow[]>(() => {
  const projectsByFolder = new Map<number, Cd.ProjectItem[]>()
  for (const project of props.projects) {
    const list = projectsByFolder.get(project.folder_id)
    if (list) {
      list.push(project)
    } else {
      projectsByFolder.set(project.folder_id, [project])
    }
  }
  const collapsed = new Set(props.collapsedIds)
  const result: TreeRow[] = []
  const walk = (nodes: Cd.FolderNode[], depth: number) => {
    for (const folder of nodes) {
      const children = folder.children ?? []
      const items = projectsByFolder.get(folder.id) ?? []
      const expanded = !collapsed.has(folder.id)
      result.push({
        key: `folder-${folder.id}`,
        kind: "folder",
        depth,
        folder,
        expanded,
        hasChildren: children.length > 0 || items.length > 0
      })
      if (!expanded) {
        continue
      }
      walk(children, depth + 1)
      for (const project of items) {
        result.push({ key: `project-${project.id}`, kind: "project", depth: depth + 1, project })
      }
    }
  }
  walk(props.folders, 0)
  return result
})

/** 点击行：文件夹=选中过滤，项目=进详情 */
function onRowClick(row: TreeRow) {
  if (row.kind === "folder" && row.folder) {
    emit("selectFolder", row.folder.id)
    return
  }
  if (row.project) {
    emit("openProject", row.project)
  }
}

/** 右键行：带节点与鼠标坐标上抛，由目录页生成对应菜单；移动端（showActions）不弹右键菜单 */
function onRowMenu(row: TreeRow, event: MouseEvent) {
  if (props.showActions) {
    return
  }
  const payload = { x: event.clientX, y: event.clientY }
  if (row.kind === "folder" && row.folder) {
    emit("folderMenu", { folder: row.folder, ...payload })
    return
  }
  if (row.project) {
    emit("projectMenu", { project: row.project, ...payload })
  }
}

/** 空白区域右键（滚动区容器），行内已 stop，不会冒泡到这里；移动端不弹右键菜单 */
function onBlankMenu(event: MouseEvent) {
  if (props.showActions) {
    return
  }
  emit("blankMenu", { x: event.clientX, y: event.clientY })
}

/** 行样式：项目行缩进弱化，选中文件夹高亮 */
function rowClass(row: TreeRow) {
  return {
    "is-project": row.kind === "project",
    "active": row.kind === "folder" && row.folder?.id === props.selectedFolderId
  }
}

/** 行内「更多操作」选项：与桌面右键菜单动作保持一致，顺序略调为先主操作后危险操作 */
interface RowActionOption {
  command: string
  label: string
  danger?: boolean
}

function rowActions(row: TreeRow): RowActionOption[] {
  if (row.kind === "folder") {
    return [
      { command: "rename-folder", label: "重命名" },
      { command: "create-subfolder", label: "新建子文件夹" },
      { command: "create-project-in-folder", label: "在此新建项目" },
      { command: "delete-folder", label: "删除", danger: true }
    ]
  }
  return [
    { command: "open-project", label: "进入详情" },
    { command: "edit-project", label: "编辑" },
    { command: "delete-project", label: "删除", danger: true }
  ]
}

/** 行内「更多操作」选中：把目标与命令一并上抛，由目录页复用右键命令分派 */
function onRowAction(row: TreeRow, command: unknown) {
  const payload = { command: String(command) }
  if (row.kind === "folder" && row.folder) {
    emit("rowAction", { folder: row.folder, ...payload })
    return
  }
  if (row.project) {
    emit("rowAction", { project: row.project, ...payload })
  }
}
</script>

<template>
  <div class="dir-tree">
    <div v-if="props.showHeader" class="tree-header">
      <span class="tree-title">目录</span>
    </div>

    <div v-if="props.failed" class="tree-failed">
      <span>加载失败</span>
      <el-button link type="primary" size="small" @click="emit('retry')">
        重试
      </el-button>
    </div>

    <div v-else class="tree-scroll" @contextmenu.prevent="onBlankMenu">
      <!-- 根节点：全部项目，点击回到不筛选状态 -->
      <div
        class="tree-root"
        :class="{ active: props.selectedFolderId === null }"
        @click="emit('selectFolder', null)"
      >
        <el-icon class="tree-icon root">
          <Files />
        </el-icon>
        <span class="tree-label">全部项目</span>
        <span class="tree-count">{{ props.projects.length }}</span>
      </div>

      <div v-if="!props.folders.length" class="tree-empty">
        暂无文件夹
      </div>

      <div
        v-for="row in rows"
        :key="row.key"
        class="tree-row"
        :class="rowClass(row)"
        :style="{ paddingLeft: `${8 + row.depth * 16}px` }"
        @click="onRowClick(row)"
        @contextmenu.prevent.stop="onRowMenu(row, $event)"
      >
        <template v-if="row.kind === 'folder'">
          <span
            class="tree-arrow"
            :class="{ expanded: row.expanded, invisible: !row.hasChildren }"
            @click.stop="row.folder && emit('toggleFolder', row.folder.id)"
          >
            <el-icon :size="12">
              <ArrowRight />
            </el-icon>
          </span>
          <el-icon class="tree-icon">
            <FolderOpened v-if="row.expanded && row.hasChildren" />
            <Folder v-else />
          </el-icon>
          <span class="tree-label" :title="row.folder?.name">{{ row.folder?.name }}</span>
        </template>
        <template v-else>
          <span class="tree-arrow invisible" />
          <el-icon class="tree-icon project">
            <Document />
          </el-icon>
          <span class="tree-label" :title="row.project?.name">{{ row.project?.name }}</span>
        </template>
        <!-- 移动端行内「更多操作」：代替右键，命令与桌面右键一致 -->
        <el-dropdown
          v-if="props.showActions"
          class="tree-more"
          trigger="click"
          placement="bottom-end"
          @command="command => onRowAction(row, command)"
        >
          <span class="tree-more-trigger" aria-label="更多操作" role="button" tabindex="0" @click.stop>
            <el-icon :size="16">
              <MoreFilled />
            </el-icon>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="option in rowActions(row)"
                :key="option.command"
                :command="option.command"
              >
                <span :class="{ 'row-action-danger': option.danger }">{{ option.label }}</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.dir-tree {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.tree-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  padding: 12px 12px 8px;
}
.tree-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}
.tree-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 6px 12px;
}
.tree-root,
.tree-row {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding-right: 8px;
  border-radius: 4px;
  font-size: 13px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  user-select: none;
  &:hover {
    background-color: var(--el-fill-color-light);
  }
  &.active {
    color: var(--el-color-primary);
    background-color: var(--el-color-primary-light-9);
  }
}
.tree-root {
  padding-left: 8px;
  margin-bottom: 2px;
}
.tree-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 14px;
  color: var(--el-text-color-secondary);
  .el-icon {
    transition: transform 0.2s;
  }
  &.expanded .el-icon {
    transform: rotate(90deg);
  }
  &.invisible {
    visibility: hidden;
  }
}
.tree-icon {
  flex-shrink: 0;
  font-size: 15px;
  color: var(--el-color-warning);
  &.root {
    color: var(--el-color-primary);
  }
  &.project {
    color: var(--el-text-color-secondary);
  }
}
.tree-label {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.tree-row .tree-label {
  flex: 1;
  min-width: 0;
}
.tree-more {
  flex-shrink: 0;
  margin-left: auto;
}
.tree-more-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  min-height: 28px;
  color: var(--el-text-color-secondary);
  border-radius: 4px;
  &:hover {
    color: var(--el-color-primary);
    background-color: var(--el-fill-color);
  }
}
.row-action-danger {
  color: var(--el-color-danger);
}
.tree-count {
  flex-shrink: 0;
  margin-left: auto;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.tree-empty {
  padding: 16px 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  text-align: center;
}
.tree-failed {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 16px 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

// 移动端（<992px）：行与「更多操作」触摸目标 ≥44px
@media (max-width: 991px) {
  .tree-root,
  .tree-row {
    height: auto;
    min-height: 44px;
  }
  .tree-row .tree-label {
    font-size: 14px;
  }
  .tree-more-trigger {
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
