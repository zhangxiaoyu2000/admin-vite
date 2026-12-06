<script lang="ts" setup>
import { useSseStore } from "@/pinia/stores/sse"
import StatusView from "./components/StatusOverview.vue"

/**
 * 实时状态页
 * - 入口：/monitor/realtime（桌面快捷入口 / 移动端首页「实时监测」入口）
 * - SSE 由全局 store 管理（登录后自动连接），本页只读取状态，不负责连接生命周期；刷新与推送行为不随端变化
 * - 告警与系统消息统一进入「消息中心」（右上角消息按钮），本页不展示消息列表
 * - 桌面端与移动端差异仅在样式：移动端收紧页面与卡片内边距，把宽度留给状态内容（内部单列由 StatusOverview 处理）
 */
const sseStore = useSseStore()

const { status, connected } = storeToRefs(sseStore)
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <el-alert
        v-if="!connected"
        type="warning"
        :closable="false"
        show-icon
        title="SSE 未连接，状态暂停接收"
        description="连接在登录后自动建立；若持续未连接，请检查 Token 是否过期或后端服务是否运行。"
        class="mb12"
      />

      <StatusView :status="status" />
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.mb12 {
  margin-bottom: 12px;
}

// 移动端（<992px）：收紧页面与卡片留白，避免状态内容被内边距挤压
@media (max-width: 991px) {
  .app-container {
    padding: 12px;
  }
  :deep(.el-card__body) {
    padding: 12px;
  }
  .el-alert {
    :deep(.el-alert__description) {
      overflow-wrap: anywhere;
    }
  }
}
</style>
