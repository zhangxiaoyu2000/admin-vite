<script lang="ts" setup>
import type { HealthResponseData } from "@@/apis/monitor/type"
import { healthApi } from "@@/apis/monitor"
import { useUserStore } from "@/pinia/stores/user"

const userStore = useUserStore()

const health = ref<HealthResponseData | null>(null)

const healthLoading = ref(false)

async function loadHealth() {
  healthLoading.value = true
  try {
    health.value = await healthApi()
  } catch {
    health.value = null
  } finally {
    healthLoading.value = false
  }
}

/** 权限内的快捷入口 */
const entries = computed(() => {
  const perms = userStore.permissions
  const items = []
  if (perms.includes("status")) {
    items.push({ title: "实时状态", desc: "SSE 每 5 秒推送服务器状态与告警", path: "/monitor/realtime", icon: "Odometer", type: "primary" as const })
  }
  if (perms.includes("config")) {
    items.push({ title: "系统管理", desc: "用户 / 角色 / 权限管理", path: "/system/user-mgmt", icon: "Setting", type: "warning" as const })
    items.push({ title: "系统设置", desc: "系统参数与偏好设置（建设中）", path: "/settings", icon: "Tools", type: "primary" as const })
    items.push({ title: "角色管理", desc: "角色定义与权限绑定", path: "/system/role-mgmt", icon: "User", type: "success" as const })
    items.push({ title: "权限管理", desc: "权限标识与分配管理", path: "/system/perm-mgmt", icon: "Key", type: "danger" as const })
  }
  return items
})

const router = useRouter()

onMounted(() => loadHealth())
</script>

<template>
  <div class="app-container">
    <el-row :gutter="16">
      <el-col :xs="24" :md="16">
        <el-card shadow="never">
          <template #header>
            <div class="card-header">
              <span>欢迎，{{ userStore.username || "用户" }}</span>
              <el-button size="small" :loading="healthLoading" @click="loadHealth">
                刷新健康状态
              </el-button>
            </div>
          </template>

          <div v-if="health" class="health">
            <el-tag :type="health.status === 'ok' ? 'success' : 'danger'" size="large">
              服务 {{ health.status }}
            </el-tag>
            <el-tag type="info">
              v{{ health.version }}
            </el-tag>
            <el-tag :type="health.database_ok ? 'success' : 'danger'">
              数据库 {{ health.database_ok ? "正常" : "异常" }}
            </el-tag>
            <el-tag :type="health.collect_script_ok ? 'success' : 'danger'">
              采集脚本 {{ health.collect_script_ok ? "就绪" : "缺失" }}
            </el-tag>
            <el-tag :type="health.monitor_running ? 'success' : 'info'">
              监控引擎 {{ health.monitor_running ? "运行中" : "已停止" }}
            </el-tag>
            <el-tag type="info">
              SSE 订阅者 {{ health.sse_subscribers }}
            </el-tag>
            <div class="health-time">
              检查时间 {{ health.timestamp }}
            </div>
          </div>
          <el-empty v-else :image-size="60" description="健康检查暂不可用" />
        </el-card>

        <el-card shadow="never" class="mt16">
          <template #header>
            <span>快捷入口</span>
          </template>
          <el-row :gutter="12">
            <el-col v-for="item in entries" :key="item.path" :xs="12" :md="6">
              <div class="entry" @click="router.push(item.path)">
                <el-tag :type="item.type" size="large">
                  {{ item.title }}
                </el-tag>
                <div class="entry-desc">
                  {{ item.desc }}
                </div>
              </div>
            </el-col>
          </el-row>
        </el-card>
      </el-col>

      <el-col :xs="24" :md="8">
        <el-card shadow="never">
          <template #header>
            <span>账号信息</span>
          </template>
          <el-descriptions :column="1" size="small" border>
            <el-descriptions-item label="用户名">
              {{ userStore.username }}
            </el-descriptions-item>
            <el-descriptions-item label="角色">
              <el-tag v-for="r in userStore.roles" :key="r" size="small" class="mr8">
                {{ r }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="权限">
              <el-tag v-for="p in userStore.permissions" :key="p" size="small" type="info" class="mr8">
                {{ p }}
              </el-tag>
            </el-descriptions-item>
          </el-descriptions>
          <div class="tips">
            数据每 5 秒经 SSE 推送（无拉取接口）；告警可通过右上角消息中心查看。
          </div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.health {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  .health-time {
    width: 100%;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
.mt16 {
  margin-top: 16px;
}
.entry {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  padding: 14px;
  margin-bottom: 12px;
  cursor: pointer;
  transition: all 0.2s;
  &:hover {
    border-color: var(--el-color-primary);
    transform: translateY(-2px);
  }
  .entry-desc {
    margin-top: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    line-height: 1.5;
  }
}
.mr8 {
  margin-right: 6px;
}
.tips {
  margin-top: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.6;
}
</style>
