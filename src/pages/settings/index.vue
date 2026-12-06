<script lang="ts" setup>
import { Setting } from "@element-plus/icons-vue"
import { useUserStore } from "@/pinia/stores/user"
import AiAccountCard from "./components/AiAccountCard.vue"

/**
 * 系统设置
 * - 「AI 服务账户」卡片仅 admin 角色可见，其余角色只看占位说明
 * - 只读 userStore.roles 判断权限，不修改 store，也不新增路由/菜单
 */
const userStore = useUserStore()

const isAiAdmin = computed(() => userStore.roles.includes("admin"))
</script>

<template>
  <div class="app-container">
    <AiAccountCard v-if="isAiAdmin" />
    <el-card shadow="never">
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
</style>
