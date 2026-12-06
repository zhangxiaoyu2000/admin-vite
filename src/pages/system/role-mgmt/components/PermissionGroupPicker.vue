<script lang="ts" setup>
import type * as Permissions from "@/common/apis/permissions/type"
import { useDevice } from "@@/composables/useDevice"
import { ArrowDown } from "@element-plus/icons-vue"

/**
 * 权限分组勾选组件
 * - 按「菜单 / 按钮 / 接口」三节展示权限勾选项，分组依据 is_menu / is_button / is_api
 * - 多类型权限在对应各节各渲染一个 checkbox，value 均为其 name，共享同一权限名数组，勾选状态天然一致
 * - 三类型标记全 false 的权限不展示（已选值中的此类 name 保留在 v-model 里提交，回显时无对应勾选态）
 * - 入口：角色管理页的新增角色 / 分配权限弹窗
 * - 桌面端（>=992px）：三节顺序纵向铺开，勾选项行内排布，与既有布局一致
 * - 移动端（isMobile）：分组标题作为展开 / 收起开关（显示该组已选数量），勾选项纵向占满整行、
 *   整块限高可滚动，避免权限多时把弹窗主体撑得很长
 */

const props = defineProps<{
  /** 权限选项列表（GET /permissions 返回，含三类型标记，沿用返回顺序） */
  options: Permissions.PermissionItem[]
}>()

/** 选中的权限名数组（与父级对话框共享，提交体直接使用） */
const model = defineModel<string[]>({ required: true })

const { isMobile } = useDevice()

/** 分组节 */
interface PickerSection {
  /** 节标题 */
  title: string
  /** 该节渲染的权限（沿用选项返回顺序，不额外重排） */
  items: Permissions.PermissionItem[]
}

// 三节按 issue 正文顺序排列；全 false 的权限不会落入任何一节
const sections = computed<PickerSection[]>(() => [
  { title: "菜单", items: props.options.filter(item => item.is_menu) },
  { title: "按钮", items: props.options.filter(item => item.is_button) },
  { title: "接口", items: props.options.filter(item => item.is_api) }
])

/** 移动端分组展开状态：缺省视为展开，只记录被用户收起的节 */
const collapsedSections = ref<Record<string, boolean>>({})

function isSectionOpen(title: string) {
  return !collapsedSections.value[title]
}

function toggleSection(title: string) {
  collapsedSections.value[title] = !collapsedSections.value[title]
}

/** 该组已选数量：只统计本节渲染的权限，与可见勾选项一一对应 */
function selectedCount(section: PickerSection) {
  return section.items.filter(item => model.value.includes(item.name)).length
}
</script>

<template>
  <el-checkbox-group v-model="model" class="perm-group-picker" :class="{ 'perm-group-picker--mobile': isMobile }">
    <div v-for="section in sections" :key="section.title" class="perm-section">
      <!-- 移动端：整行标题作为展开 / 收起开关，右侧显示该组已选数量 -->
      <button
        v-if="isMobile"
        type="button"
        class="perm-section-toggle"
        :aria-expanded="isSectionOpen(section.title)"
        @click="toggleSection(section.title)"
      >
        <span class="perm-section-toggle-title">{{ section.title }}</span>
        <span class="perm-section-toggle-count">{{ selectedCount(section) }} / {{ section.items.length }}</span>
        <el-icon class="perm-section-toggle-icon" :class="{ 'is-open': isSectionOpen(section.title) }">
          <ArrowDown />
        </el-icon>
      </button>
      <div v-else class="perm-section-title">
        {{ section.title }}
      </div>
      <el-collapse-transition>
        <div v-show="!isMobile || isSectionOpen(section.title)" class="perm-section-body">
          <template v-if="section.items.length">
            <el-checkbox
              v-for="item in section.items"
              :key="`${section.title}-${item.id}`"
              :value="item.name"
              class="perm-checkbox"
            >
              <span class="perm-option">
                <span>{{ item.name }}</span>
                <span v-if="item.description" class="perm-option-desc">{{ item.description }}</span>
              </span>
            </el-checkbox>
          </template>
          <div v-else class="perm-section-empty">
            暂无
          </div>
        </div>
      </el-collapse-transition>
    </div>
  </el-checkbox-group>
</template>

<style lang="scss" scoped>
.perm-section {
  margin-bottom: 12px;
}
.perm-section-title {
  font-weight: 600;
  margin-bottom: 4px;
}
.perm-section-empty {
  color: var(--el-text-color-placeholder);
  font-size: 12px;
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

// #region 移动端：纵向排布 + 分组折叠 + 限高滚动
.perm-group-picker--mobile {
  max-height: 55vh;
  padding-right: 4px;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;

  .perm-section {
    margin-bottom: 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }
  // 每个勾选项独占一行，触摸目标 ≥44px
  .perm-checkbox {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 44px;
    margin-right: 0;

    :deep(.el-checkbox__label) {
      white-space: normal;
      word-break: break-all;
    }
  }
}
.perm-section-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 0;
  font: inherit;
  font-weight: 600;
  color: var(--el-text-color-primary);
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
}
.perm-section-toggle-title {
  flex-shrink: 0;
}
.perm-section-toggle-count {
  margin-left: auto;
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}
.perm-section-toggle-icon {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
  transition: transform 0.2s;
  &.is-open {
    transform: rotate(180deg);
  }
}
// #endregion
</style>
