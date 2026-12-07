<script lang="ts" setup>
import type * as Cd from "@@/apis/cd/type"
import { formatDateTime } from "@@/utils/datetime"
import { MoreFilled } from "@element-plus/icons-vue"

/**
 * 项目目录页的项目条目（网格卡片 / 列表行两种形态）
 * - 入口：目录页内容区，按视图模式传 layout="card" | "row"
 * - 展示：名称、类型徽标、技术栈（最多 3 个 + 省略数）、私有标记、钩子数、最近部署状态与时间
 * - 点击整条 emit("open")，由目录页跳转 /projects/:id；组件自身不取数据
 * - 右键整条 emit("contextmenu", { project, x, y })，由目录页复用项目右键菜单（进入详情/编辑/删除）
 * - 移动端（showActions）：右上角「更多操作」下拉代替右键，emit("action", 命令) 由目录页分派
 */
const props = defineProps<{
  /** 树中项目条目（含部署概要 summary） */
  project: Cd.ProjectItem
  /** 展示形态：card 网格卡片 / row 列表行 */
  layout: "card" | "row"
  /** 是否显示「更多操作」下拉（移动端无右键时开启） */
  showActions?: boolean
}>()

const emit = defineEmits<{
  /** 点击条目（进入项目详情） */
  open: []
  /** 更多操作选中的命令（与右键菜单命令一致：open-project / edit-project / delete-project） */
  action: [command: string]
  /** 右键条目：上抛项目与视口坐标，由目录页打开项目右键菜单 */
  contextmenu: [payload: { project: Cd.ProjectItem, x: number, y: number }]
}>()

/** 类型徽标文案：mono 单体 / distributed 分布式 */
const typeLabel = computed(() => (props.project.project_type === "distributed" ? "分布式" : "单体"))

/** 类型徽标颜色：分布式用警告色，与单体的主色区分 */
const typeTagType = computed<"primary" | "warning">(() => (props.project.project_type === "distributed" ? "warning" : "primary"))

/** 技术栈只取 value 展示，最多 3 个，其余折叠成 +N */
const techValues = computed(() => Object.values(props.project.tech_stack ?? {}))

const visibleTech = computed(() => techValues.value.slice(0, 3))

const hiddenTech = computed(() => techValues.value.slice(3))

/** 部署状态 → 文案与标签颜色 */
const DEPLOY_META: Record<Cd.DeployStatus, { label: string, type: "info" | "warning" | "success" | "danger" }> = {
  queued: { label: "排队中", type: "info" },
  running: { label: "部署中", type: "warning" },
  success: { label: "成功", type: "success" },
  failed: { label: "失败", type: "danger" }
}

/** 项目/盒子状态展示（P1-01：offline/failed 用红色） */
type StatusTagType = "primary" | "success" | "info" | "warning" | "danger"

const PROJECT_STATUS_META: Record<string, { label: string, type: StatusTagType }> = {
  running: { label: "运行中", type: "success" },
  provisioning: { label: "创建中", type: "warning" },
  creating: { label: "创建中", type: "warning" },
  paused: { label: "已暂停", type: "info" },
  offline: { label: "AI Box 离线", type: "danger" },
  failed: { label: "异常", type: "danger" },
  destroying: { label: "销毁中", type: "warning" },
  destroyed: { label: "已销毁", type: "info" }
}

const BOX_STATUS_META: Record<string, { label: string, type: StatusTagType }> = {
  creating: { label: "创建中", type: "warning" },
  starting: { label: "启动中", type: "warning" },
  running: { label: "运行中", type: "success" },
  paused: { label: "已暂停", type: "info" },
  stopping: { label: "停止中", type: "warning" },
  stopped: { label: "已停止", type: "info" },
  migrating: { label: "迁移中", type: "warning" },
  destroying: { label: "销毁中", type: "warning" },
  destroyed: { label: "已销毁", type: "info" },
  failed: { label: "异常", type: "danger" },
  offline: { label: "离线", type: "danger" },
  none: { label: "无盒子", type: "info" }
}

/** 项目状态（后端未返回 status 时返回 null，不展示假状态） */
const projectStatusMeta = computed(() => {
  const status = props.project.status
  return status ? (PROJECT_STATUS_META[status] ?? { label: status, type: "info" as StatusTagType }) : null
})

/** AI Box 状态（与项目状态相同文案时不重复展示） */
const boxStatusMeta = computed(() => {
  const status = props.project.box_status
  if (!status || status === props.project.status) {
    return null
  }
  return BOX_STATUS_META[status] ?? { label: status, type: "info" as StatusTagType }
})

/** 可见性文案（旧后端不返回时为空） */
const visibilityLabel = computed(() => {
  const map: Record<string, string> = { private: "私有", team: "团队", public: "公开" }
  return props.project.visibility ? map[props.project.visibility] ?? "" : ""
})

/** 最近部署状态（null=从未部署） */
const deployMeta = computed(() => {
  const status = props.project.summary?.last_deploy_status
  return status ? DEPLOY_META[status] : null
})

/** 最近部署时间（列表空间有限，只保留到分钟） */
const deployTime = computed(() => {
  const at = props.project.summary?.last_deploy_at
  return at ? formatDateTime(at, "YYYY-MM-DD HH:mm") : ""
})

/** 钩子数（summary 缺失时按 0 展示） */
const hooksCount = computed(() => props.project.summary?.hooks_count ?? 0)

/** 「更多操作」选项：与目录页右键的项目菜单保持一致 */
const ACTION_OPTIONS = [
  { command: "open-project", label: "进入详情" },
  { command: "edit-project", label: "编辑" },
  { command: "delete-project", label: "删除", danger: true }
]

/** 下拉选中：命令原样上抛，由目录页复用右键命令分派 */
function onAction(command: unknown) {
  emit("action", String(command))
}

/** 右键条目：阻止浏览器默认菜单并阻止冒泡到内容区空白菜单，把坐标交给目录页 */
function onContextMenu(event: MouseEvent) {
  emit("contextmenu", { project: props.project, x: event.clientX, y: event.clientY })
}
</script>

<template>
  <div v-if="props.layout === 'card'" class="project-card" @click="emit('open')" @contextmenu.prevent.stop="onContextMenu">
    <div class="card-head">
      <span class="project-name" :title="props.project.name">{{ props.project.name }}</span>
      <div class="card-head-right">
        <el-tag v-if="projectStatusMeta" size="small" :type="projectStatusMeta.type" effect="light">
          {{ projectStatusMeta.label }}
        </el-tag>
        <el-tag v-if="boxStatusMeta" size="small" :type="boxStatusMeta.type" effect="plain" title="AI Box 状态">
          Box {{ boxStatusMeta.label }}
        </el-tag>
        <el-tag size="small" :type="typeTagType" effect="plain">
          {{ typeLabel }}
        </el-tag>
        <el-dropdown v-if="props.showActions" class="entry-more" trigger="click" placement="bottom-end" @command="onAction">
          <span class="entry-more-trigger" aria-label="更多操作" role="button" tabindex="0" @click.stop>
            <el-icon :size="16">
              <MoreFilled />
            </el-icon>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="option in ACTION_OPTIONS"
                :key="option.command"
                :command="option.command"
              >
                <span :class="{ 'entry-action-danger': option.danger }">{{ option.label }}</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>
    <div class="card-tech">
      <el-tag v-for="tech in visibleTech" :key="tech" size="small" type="info" effect="plain">
        {{ tech }}
      </el-tag>
      <span v-if="hiddenTech.length" class="tech-more" :title="hiddenTech.join('、')">+{{ hiddenTech.length }}</span>
      <span v-if="!techValues.length" class="tech-empty">未填写技术栈</span>
    </div>
    <div class="card-meta">
      <el-tag v-if="props.project.is_private" size="small" type="warning" effect="light">
        私有仓库
      </el-tag>
      <span v-if="visibilityLabel" class="meta-item">可见性 {{ visibilityLabel }}</span>
      <span class="meta-item">钩子 {{ hooksCount }}</span>
      <span v-if="deployMeta" class="meta-item">
        <el-tag size="small" :type="deployMeta.type" effect="light">
          {{ deployMeta.label }}
        </el-tag>
        <span class="deploy-time">{{ deployTime }}</span>
      </span>
      <span v-else class="meta-item deploy-never">从未部署</span>
    </div>
  </div>

  <div v-else class="project-row" :class="{ 'with-actions': props.showActions }" @click="emit('open')" @contextmenu.prevent.stop="onContextMenu">
    <span class="project-name" :title="props.project.name">{{ props.project.name }}</span>
    <el-tag size="small" :type="typeTagType" effect="plain">
      {{ typeLabel }}
    </el-tag>
    <div class="row-status">
      <el-tag v-if="projectStatusMeta" size="small" :type="projectStatusMeta.type" effect="light">
        {{ projectStatusMeta.label }}
      </el-tag>
      <el-tag v-if="boxStatusMeta" size="small" :type="boxStatusMeta.type" effect="plain">
        Box {{ boxStatusMeta.label }}
      </el-tag>
      <span v-if="!projectStatusMeta && !boxStatusMeta" class="row-muted">—</span>
    </div>
    <div class="row-tech">
      <el-tag v-for="tech in visibleTech" :key="tech" size="small" type="info" effect="plain">
        {{ tech }}
      </el-tag>
      <span v-if="hiddenTech.length" class="tech-more" :title="hiddenTech.join('、')">+{{ hiddenTech.length }}</span>
      <span v-if="!techValues.length" class="tech-empty">未填写</span>
    </div>
    <el-tag v-if="props.project.is_private" size="small" type="warning" effect="light">
      私有
    </el-tag>
    <span v-else class="row-muted">公开</span>
    <span class="row-muted">钩子 {{ hooksCount }}</span>
    <div v-if="deployMeta" class="row-deploy">
      <el-tag size="small" :type="deployMeta.type" effect="light">
        {{ deployMeta.label }}
      </el-tag>
      <span class="deploy-time">{{ deployTime }}</span>
    </div>
    <div v-else class="row-deploy deploy-never">
      从未部署
    </div>
    <el-dropdown v-if="props.showActions" class="entry-more" trigger="click" placement="bottom-end" @command="onAction">
      <span class="entry-more-trigger" aria-label="更多操作" role="button" tabindex="0" @click.stop>
        <el-icon :size="16">
          <MoreFilled />
        </el-icon>
      </span>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item
            v-for="option in ACTION_OPTIONS"
            :key="option.command"
            :command="option.command"
          >
            <span :class="{ 'entry-action-danger': option.danger }">{{ option.label }}</span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<style lang="scss" scoped>
.project-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  background-color: var(--el-bg-color);
  cursor: pointer;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
  &:hover {
    border-color: var(--el-color-primary-light-5);
    box-shadow: var(--el-box-shadow-light);
  }
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.card-head-right {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 6px;
}
.entry-more {
  flex-shrink: 0;
}
.entry-more-trigger {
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
.entry-action-danger {
  color: var(--el-color-danger);
}
.project-name {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.card-tech {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-height: 22px;
}
.tech-more {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.tech-empty {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
.card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.deploy-time {
  font-size: 12px;
}
.deploy-never {
  color: var(--el-text-color-placeholder);
}
.project-row {
  display: grid;
  grid-template-columns: minmax(150px, 1.2fr) 74px minmax(120px, 1fr) minmax(140px, 1.6fr) 64px 64px minmax(140px, 1fr);
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background-color: var(--el-bg-color);
  font-size: 13px;
  cursor: pointer;
  &:hover {
    border-color: var(--el-color-primary-light-5);
    background-color: var(--el-fill-color-extra-light);
  }
}
.row-status {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}
.row-tech {
  display: flex;
  flex-wrap: nowrap;
  gap: 4px;
  overflow: hidden;
}
.row-muted {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.row-deploy {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.project-row.with-actions {
  grid-template-columns:
    minmax(130px, 1.2fr)
    64px
    minmax(110px, 1fr)
    minmax(120px, 1.6fr)
    56px
    56px
    minmax(130px, 1fr)
    36px;
}

// 移动端（<992px）：列表行改为纵向单列，触屏无右键用右上角更多操作
@media (max-width: 991px) {
  .project-card {
    padding: 12px 14px;
    gap: 8px;
  }
  .project-row {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 12px 48px 12px 14px;
  }
  .project-row .entry-more {
    position: absolute;
    top: 6px;
    right: 6px;
  }
  .entry-more-trigger {
    min-width: 44px;
    min-height: 44px;
  }
  .project-name {
    font-size: 15px;
  }
  .row-tech {
    flex-wrap: wrap;
    overflow: visible;
  }
  .row-deploy {
    justify-content: flex-start;
  }
}
</style>
