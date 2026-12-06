<script lang="ts" setup>
import type { Component } from "vue"
import { ArrowRight } from "@element-plus/icons-vue"

/**
 * 「我的」页入口行
 * - 入口：mine/index.vue 的「常用功能 / 系统管理 / 应用」分组
 * - 职责：统一图标 + 标题 + 说明 + 右箭头的行样式，保证触摸目标 ≥44px
 * - 跳转：传入 path 时点击直接路由跳转；不传 path 时只派发 select 事件（如「安装到桌面」）
 */
interface Props {
  /** 左侧图标组件 */
  icon: Component
  /** 入口标题 */
  title: string
  /** 入口说明（可选） */
  desc?: string
  /** 目标路由；不传时由父组件监听 select 自行处理 */
  path?: string
  /** 尾部辅助文案（如「处理中」），有值时替代右箭头 */
  extra?: string
  /** 不可点击（安装弹窗处理中防重复点击） */
  disabled?: boolean
}

const { icon, title, desc, path, extra, disabled = false } = defineProps<Props>()

const emit = defineEmits<{
  select: []
}>()

const router = useRouter()

function handleClick() {
  if (disabled) {
    return
  }
  if (path) {
    router.push(path)
  }
  emit("select")
}
</script>

<template>
  <button type="button" class="mine-entry" :class="{ disabled }" :disabled="disabled" @click="handleClick">
    <el-icon class="entry-icon" :size="20">
      <component :is="icon" />
    </el-icon>
    <span class="entry-body">
      <span class="entry-title">{{ title }}</span>
      <span v-if="desc" class="entry-desc">{{ desc }}</span>
    </span>
    <span v-if="extra" class="entry-extra">{{ extra }}</span>
    <el-icon v-else class="entry-arrow" :size="16">
      <ArrowRight />
    </el-icon>
  </button>
</template>

<style lang="scss" scoped>
.mine-entry {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 56px;
  padding: 12px 14px;
  font-family: inherit;
  color: var(--el-text-color-primary);
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: none;
  // 关闭移动端点击高亮闪烁
  -webkit-tap-highlight-color: transparent;
  transition: background-color 0.2s;

  &:not(:last-child) {
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  &:active {
    background: var(--el-fill-color-light);
  }

  &.disabled {
    cursor: default;
    opacity: 0.6;
  }

  .entry-icon {
    flex-shrink: 0;
    color: var(--el-color-primary);
  }

  .entry-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .entry-title {
    font-size: 15px;
    line-height: 1.4;
  }

  .entry-desc {
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }

  .entry-extra {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .entry-arrow {
    flex-shrink: 0;
    color: var(--el-text-color-placeholder);
  }
}
</style>
