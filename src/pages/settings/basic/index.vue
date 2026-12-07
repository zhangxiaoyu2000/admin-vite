<script lang="ts" setup>
import { Setting } from "@element-plus/icons-vue"

/**
 * 系统设置 - 基础设置（#125）
 * - 承接原 settings/index.vue 的占位内容，不含 AI 服务账户、技能市场与平台设置
 *   这三部分分别迁移到 /settings/ai-account、/skills 与 /settings/llm、/settings/platform
 * - 本页不请求接口，仅展示占位说明
 * - 移动端（<992px）：内边距收窄、卡片全宽单列、占位文案可换行；桌面端保持不变
 */
</script>

<template>
  <div class="app-container settings-basic-page">
    <el-card shadow="never" class="placeholder-card">
      <el-empty description="更多系统设置功能建设中">
        <template #image>
          <el-icon :size="60" class="placeholder-icon">
            <Setting />
          </el-icon>
        </template>
        <div class="placeholder-tip">
          系统设置的其他内容后续再定，敬请期待
        </div>
      </el-empty>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.placeholder-icon {
  color: var(--el-color-primary-light-5);
}
.placeholder-tip {
  color: var(--el-text-color-secondary);
  font-size: 13px;
}

// 移动端（<992px）：页面内边距收窄，卡片全宽单列，占位文案可换行；桌面端保持不变
@media (max-width: 991px) {
  .settings-basic-page {
    padding: 12px;
  }
  .placeholder-card {
    :deep(.el-card__body) {
      padding: 12px;
    }
  }
  :deep(.el-empty__description p) {
    word-break: break-word;
  }
}
</style>
