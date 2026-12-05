<script lang="ts" setup>
import type * as Permissions from "@/common/apis/permissions/type"

/**
 * 权限分组勾选组件
 * - 按「菜单 / 按钮 / 接口」三节展示权限勾选项，分组依据 is_menu / is_button / is_api
 * - 多类型权限在对应各节各渲染一个 checkbox，value 均为其 name，共享同一权限名数组，勾选状态天然一致
 * - 三类型标记全 false 的权限不展示（已选值中的此类 name 保留在 v-model 里提交，回显时无对应勾选态）
 */

const props = defineProps<{
  /** 权限选项列表（GET /permissions 返回，含三类型标记，沿用返回顺序） */
  options: Permissions.PermissionItem[]
}>()

/** 选中的权限名数组（与父级对话框共享，提交体直接使用） */
const model = defineModel<string[]>({ required: true })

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
</script>

<template>
  <el-checkbox-group v-model="model" class="perm-group-picker">
    <div v-for="section in sections" :key="section.title" class="perm-section">
      <div class="perm-section-title">
        {{ section.title }}
      </div>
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
</style>
