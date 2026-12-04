<script lang="ts" setup>
import { Setting } from "@element-plus/icons-vue"
/**
 * 系统设置（占位页）
 * - 顶级菜单「系统设置」对应的页面，本轮仅占位
 * - 具体功能与配套接口由后续同模块增量波次补充
 */
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <el-empty description="功能建设中">
        <template #image>
          <el-icon :size="60" class="placeholder-icon">
            <Setting />
          </el-icon>
        </template>
        <div class="placeholder-tip">
          系统设置的具体内容后续再定，敬请期待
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
</style>
