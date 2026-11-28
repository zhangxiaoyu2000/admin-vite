<script lang="ts" setup>
import type { BlacklistItem } from "@@/apis/system/type"
import { blacklistApi } from "@@/apis/system"

const loading = ref(false)

const list = ref<BlacklistItem[]>([])

async function load() {
  loading.value = true
  try {
    list.value = await blacklistApi()
  }
  catch (error: any) {
    ElMessage.error(error?.message || "加载黑名单失败")
  }
  finally {
    loading.value = false
  }
}

onMounted(() => load())
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <template #header>
        <div class="card-header">
          <span>IP 黑名单 <el-tag size="small" type="info" class="ml8">最近 100 条</el-tag></span>
          <el-button size="small" :loading="loading" @click="load">刷新</el-button>
        </div>
      </template>
      <el-table v-loading="loading" :data="list" border>
        <el-table-column prop="ip" label="IP 地址" min-width="140" />
        <el-table-column prop="reason" label="原因" min-width="200" show-overflow-tooltip />
        <el-table-column prop="hit_count" label="命中次数" width="90" />
        <el-table-column prop="blocked_at" label="封禁时间" min-width="160" />
        <el-table-column prop="unblock_at" label="解封时间" min-width="160" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="String(row.status).toLowerCase() === 'active' ? 'danger' : 'info'">
              {{ row.status }}
            </el-tag>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!loading && !list.length" description="暂无封禁记录" />
      <div class="tips">
        封禁由后端 IP 限流自动触发（分级滑动窗口，超限封禁 300 秒，到期自动解封）；此页只读。
      </div>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.ml8 {
  margin-left: 8px;
}
.tips {
  margin-top: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
