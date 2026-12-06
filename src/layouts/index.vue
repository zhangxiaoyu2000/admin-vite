<script lang="ts" setup>
import { useDevice } from "@@/composables/useDevice"
import { useLayoutMode } from "@@/composables/useLayoutMode"
import { useWatermark } from "@@/composables/useWatermark"
import { getCssVar, setCssVar } from "@@/utils/css"
import { useSettingsStore } from "@/pinia/stores/settings"
import { AppTabBar, Assistant, RightPanel, Settings } from "./components"
import { useResize } from "./composables/useResize"
import LeftMode from "./modes/LeftMode.vue"
import LeftTopMode from "./modes/LeftTopMode.vue"
import TopMode from "./modes/TopMode.vue"

// Layout 布局响应式
useResize()

const { setWatermark, clearWatermark } = useWatermark()

const { isMobile } = useDevice()

const { isLeft, isTop, isLeftTop } = useLayoutMode()

const settingsStore = useSettingsStore()

const { showSettings, showTagsView, showWatermark } = storeToRefs(settingsStore)

// #region 隐藏标签栏时删除其高度，是为了让 Logo 组件高度和 Header 区域高度始终一致
const cssVarName = "--v3-tagsview-height"

const v3TagsviewHeight = getCssVar(cssVarName)

watchEffect(() => {
  // 移动端不展示 TagsView，其高度同样归零，保证侧边栏 Logo 与 Header 高度一致
  showTagsView.value && !isMobile.value ? setCssVar(cssVarName, v3TagsviewHeight) : setCssVar(cssVarName, "0px")
})
// #endregion

// 开启或关闭系统水印
watchEffect(() => {
  showWatermark.value && import.meta.env.VITE_APP_TITLE
    ? setWatermark(import.meta.env.VITE_APP_TITLE)
    : clearWatermark()
})
</script>

<template>
  <div class="layout-root">
    <!-- 左侧模式 -->
    <LeftMode v-if="isLeft || isMobile" />
    <!-- 顶部模式 -->
    <TopMode v-else-if="isTop" />
    <!-- 混合模式 -->
    <LeftTopMode v-else-if="isLeftTop" />
    <!-- 右侧设置面板（移动端隐藏桌面辅助入口） -->
    <RightPanel v-if="showSettings && !isMobile">
      <Settings />
    </RightPanel>
    <!-- 全局悬浮 AI 助手（与 RightPanel 平级，三种布局模式与移动端共用同一实例） -->
    <Assistant />
    <!-- 移动端底部导航（仅 isMobile 时渲染） -->
    <AppTabBar />
  </div>
</template>

<style lang="scss" scoped>
// 底部 TabBar 高度，供 AppMain 预留底部空间与 Assistant 避让使用
.layout-root {
  --v3-tabbar-height: 50px;
}
</style>
