<script lang="ts" setup>
import type { UserItem } from "@@/apis/system/type"
import { usersApi } from "@@/apis/system"

const loading = ref(false)

const list = ref<UserItem[]>([])

async function load() {
  loading.value = true
  try {
    list.value = await usersApi()
  }
  catch (error: any) {
    ElMessage.error(error?.message || "加载用户列表失败")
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
          <span>用户与角色</span>
          <el-button size="small" :loading="loading" @click="load">刷新</el-button>
        </div>
      </template>
      <el-table v-loading="loading" :data="list" border>
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column prop="username" label="用户名" min-width="120" />
        <el-table-column prop="display_name" label="显示名" min-width="120" />
        <el-table-column label="角色" min-width="140">
          <template #default="{ row }">
            <template v-if="row.roles">
              <el-tag v-for="r in String(row.roles).split(',')" :key="r" size="small" class="mr8">{{ r }}</el-tag>
            </template>
            <el-tag v-else size="small" type="info">无角色</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="Number(row.status) === 1 ? 'success' : 'danger'">
              {{ Number(row.status) === 1 ? "启用" : "停用" }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="创建时间" min-width="160" />
      </el-table>
      <div class="tips">
        提示：用户 / 角色 / 权限的增删改接口尚未在后端提供，当前为只读视图；权限标识为 status / analyze / events / config，admin 角色天然全权限。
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
.mr8 {
  margin-right: 6px;
}
.tips {
  margin-top: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
