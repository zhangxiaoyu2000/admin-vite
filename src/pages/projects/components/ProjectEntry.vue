<script lang="ts" setup>
import type * as Cd from "@@/apis/cd/type"
import { formatDateTime } from "@@/utils/datetime"

/**
 * 项目目录页的项目条目（网格卡片 / 列表行两种形态）
 * - 入口：目录页内容区，按视图模式传 layout="card" | "row"
 * - 展示：名称、类型徽标、技术栈（最多 3 个 + 省略数）、私有标记、钩子数、最近部署状态与时间
 * - 点击整条 emit("open")，由目录页跳转 /projects/:id；组件自身不取数据
 */
const props = defineProps<{
  /** 树中项目条目（含部署概要 summary） */
  project: Cd.ProjectItem
  /** 展示形态：card 网格卡片 / row 列表行 */
  layout: "card" | "row"
}>()

const emit = defineEmits<{
  /** 点击条目（进入项目详情） */
  open: []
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
</script>

<template>
  <div v-if="props.layout === 'card'" class="project-card" @click="emit('open')">
    <div class="card-head">
      <span class="project-name" :title="props.project.name">{{ props.project.name }}</span>
      <el-tag size="small" :type="typeTagType" effect="plain">
        {{ typeLabel }}
      </el-tag>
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
        私有
      </el-tag>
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

  <div v-else class="project-row" @click="emit('open')">
    <span class="project-name" :title="props.project.name">{{ props.project.name }}</span>
    <el-tag size="small" :type="typeTagType" effect="plain">
      {{ typeLabel }}
    </el-tag>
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
  grid-template-columns: minmax(150px, 1.2fr) 74px minmax(140px, 1.6fr) 64px 64px minmax(140px, 1fr);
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
</style>
