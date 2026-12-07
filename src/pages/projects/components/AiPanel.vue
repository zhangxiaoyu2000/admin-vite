<script lang="ts" setup>
import ProgressCards from "@/pages/dashboard/components/collab/ProgressCards.vue"

/**
 * 项目详情页「AI 开发」区
 * - 入口：/projects/:id 详情页（页面骨架由 project-cd 的 #40 提供），本组件填充其占位容器
 * - 内容：本项目开发进度（复用首页进度卡片，按 projectId 只展示本项目）+ 需求分析聊天室入口
 * - 关联键：projectId（路由参数 id）；projectName 仅用于展示
 * - 失败态：ai-collab 接口不可用时只影响本区（进度卡片自身显示「加载失败」+ 重试），详情页主体不受影响
 * - projectId 非法/缺失时只提示，不按名称兜底匹配，不阻断详情页
 * - 移动端（<992px）：标题与按钮纵向排列、入口按钮全宽（触摸目标 ≥44px）；桌面端保持标题左/按钮右
 */

const props = defineProps<{
  /** 当前项目 ID（进度与会话均按 projectId 匹配；undefined 表示未解析出来） */
  projectId?: number
  /** 当前项目名称（仅展示） */
  projectName?: string
}>()

const router = useRouter()

/**
 * 跳转 dashboard 对话区并携带 projectId
 * 由聊天室读取 query 后自动选中该项目；projectId 缺失时不跳转
 */
function openChat(projectId: number) {
  if (!projectId) return
  router.push({ path: "/dashboard", query: { tab: "collab", projectId: String(projectId) } })
}
</script>

<template>
  <div class="ai-panel">
    <div class="section-header">
      <div class="section-title-wrap">
        <span class="section-title">AI 开发</span>
        <el-tag v-if="props.projectName" size="small" type="info">
          {{ props.projectName }}
        </el-tag>
      </div>
      <el-button v-if="props.projectId !== undefined" size="small" type="primary" class="chat-btn" @click="openChat(props.projectId)">
        进入聊天室
      </el-button>
    </div>

    <!-- projectId 缺失时无法按项目过滤进度，只提示不阻断详情页 -->
    <el-empty v-if="props.projectId === undefined" :image-size="60" description="未获取到项目 ID，暂无法展示 AI 开发进度" />
    <ProgressCards v-else :project-id="props.projectId" @project-select="openChat" />
  </div>
</template>

<style lang="scss" scoped>
.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.section-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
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
