<script lang="ts" setup>
import SettingsBasic from "./basic/index.vue"

/**
 * 系统设置入口（#125）
 * - 薄容器：直接渲染「基础设置」页面，保证 #126 调整路由前 /settings 仍可访问
 * - 已移除 AI 服务账户、技能市场与平台设置区块的引用，各自独立为子页面
 * - 自身不请求接口、不做权限判断，具体布局与移动端适配由 basic 页面负责
 */
</script>

<template>
  <SettingsBasic />
</template>
