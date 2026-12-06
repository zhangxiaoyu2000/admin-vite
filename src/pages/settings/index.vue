<script lang="ts" setup>
import { Setting } from "@element-plus/icons-vue"
import { useUserStore } from "@/pinia/stores/user"
import AiAccountCard from "./components/AiAccountCard.vue"
import PlatformSettings from "./components/PlatformSettings.vue"
import SkillsMarket from "./components/SkillsMarket.vue"

/**
 * 系统设置
 * - 「AI 服务账户」卡片仅 admin 角色可见，其余角色只看占位说明
 * - 「技能市场」（#106）与「平台设置」（#107）为页面内区块，不新增路由/菜单；
 *   各自的写操作由组件内部按 checkPermission 判断隐藏
 * - 只读 userStore.roles 判断权限，不修改 store
 * - 移动端（<992px）：页面内卡片单列全宽、留白收窄；具体卡片适配见各自组件
 */
const userStore = useUserStore()

const isAiAdmin = computed(() => userStore.roles.includes("admin"))
</script>

<template>
  <div class="app-container settings-page">
    <AiAccountCard v-if="isAiAdmin" />
    <SkillsMarket />
    <PlatformSettings />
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
  .settings-page {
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
