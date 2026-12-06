<script lang="ts" setup>
import ProgressCards from "@/pages/dashboard/components/collab/ProgressCards.vue"

/**
 * 项目详情页「AI 开发」区
 * - 入口：/projects/:id 详情页（页面骨架由 project-cd 的 #40 提供），本组件填充其占位容器
 * - 内容：本项目开发进度（复用首页进度卡片，传项目名只展示本项目）+ 需求分析聊天室入口
 * - 失败态：ai-collab 接口不可用时只影响本区（进度卡片自身显示「加载失败」+ 重试），详情页主体不受影响
 * - 项目名为空（目录树解析失败等）时只提示，不阻断详情页
 * - 移动端（<992px）：标题与按钮纵向排列、入口按钮全宽（触摸目标 ≥44px）；桌面端保持标题左/按钮右
 */

defineProps<{
  /** 当前项目名（进度与会话均按项目名匹配；空串表示项目名未解析出来） */
  project: string
}>()

const router = useRouter()

/**
 * 跳转 dashboard 对话区并携带项目名
 * 由聊天室（#43）读取 query 后自动选中该项目；项目名为空时不跳转
 */
function openChat(projectName: string) {
  if (!projectName) return
  router.push({ path: "/dashboard", query: { tab: "collab", project: projectName } })
}
</script>

<template>
  <div class="ai-panel">
    <div class="section-header">
      <span class="section-title">AI 开发</span>
      <el-button v-if="project" size="small" type="primary" class="chat-btn" @click="openChat(project)">
        进入聊天室
      </el-button>
    </div>

    <!-- 项目名未解析出来时无法按项目过滤进度，只提示不阻断详情页 -->
    <el-empty v-if="!project" :image-size="60" description="未获取到项目名称，暂无法展示 AI 开发进度" />
    <ProgressCards v-else :project="project" @project-select="openChat" />
  </div>
</template>

<style lang="scss" scoped>
.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.section-title {
  font-size: 15px;
  font-weight: 600;
}

// 移动端（<992px）：标题与入口按钮纵向排列，按钮全宽；桌面端保持左右布局
@media (max-width: 991px) {
  .section-header {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .chat-btn {
    width: 100%;
    min-height: 44px;
    margin-left: 0;
  }
}
</style>
