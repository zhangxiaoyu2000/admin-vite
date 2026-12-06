<script lang="ts" setup>
/**
 * 首页
 * - 入口：/dashboard（底部 TabBar 首页）
 * - 桌面端（≥992px）：保持「监控 / 进度与对话」双页签与两栏布局不变
 * - 移动端（<992px）：进度优先——「进度」（默认）/「对话」两个页签，首屏为项目进度卡片单列，
 *   进度页签内提供「实时监测」入口；点击进度卡片切到「对话」页签并选中该项目
 * - 状态：页签与 URL ?tab=、项目与 URL ?projectId= 双向同步，刷新/回退后可恢复
 */
import type { HealthResponseData } from "@@/apis/monitor/type"
import { healthApi } from "@@/apis/monitor"
import { useDevice } from "@@/composables/useDevice"
import { useUserStore } from "@/pinia/stores/user"
import CollabPanel from "./components/collab/CollabPanel.vue"
import ProgressCards from "./components/collab/ProgressCards.vue"
import MobileDashboard from "./components/MobileDashboard.vue"

const userStore = useUserStore()

const { isMobile } = useDevice()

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
const route = useRoute()

type DashboardTab = "monitor" | "collab"

function normalizeTab(value: unknown): DashboardTab {
  return value === "collab" ? "collab" : "monitor"
}

/** 当前页签与 URL ?tab= 双向绑定，刷新后保持；不新增路由 */
const activeTab = ref<DashboardTab>(normalizeTab(route.query.tab))

/** URL ?projectId= 预选项目 ID（项目详情页 AI 区跳转时携带；非法/空值按「全部项目」处理） */
const projectIdQuery = computed<number | undefined>(() => {
  const raw = route.query.projectId
  const id = typeof raw === "string" ? Number(raw) : Number.NaN
  return Number.isInteger(id) && id > 0 ? id : undefined
})

/** 只替换本页需要的 query，保留其他参数；空值删除避免残留 ?projectId= */
function replaceQuery(patch: Record<string, string | undefined>) {
  const query: Record<string, string> = {}
  for (const [key, value] of Object.entries(route.query)) {
    // 旧版按名称关联的 ?project= 不再使用，写回时顺手清掉避免残留
    if (key === "project") continue
    if (typeof value === "string") query[key] = value
  }
  for (const [key, value] of Object.entries(patch)) {
    if (value) query[key] = value
    else delete query[key]
  }
  router.replace({ query })
}

function handleTabChange(name: string | number) {
  activeTab.value = normalizeTab(name)
  replaceQuery({ tab: activeTab.value })
}

function handleProjectSelect(projectId: number) {
  replaceQuery({ tab: "collab", projectId: String(projectId) })
}

function handleProjectChange(projectId: number | undefined) {
  replaceQuery({ tab: "collab", projectId: projectId === undefined ? undefined : String(projectId) })
}

type MobileTab = "progress" | "collab"

/** 移动端只有「进度 / 对话」两页签；默认进度优先，?tab=collab 时才落到对话 */
function normalizeMobileTab(value: unknown): MobileTab {
  return value === "collab" ? "collab" : "progress"
}

const mobileTab = ref<MobileTab>(normalizeMobileTab(route.query.tab))

function handleMobileTabChange(tab: MobileTab) {
  mobileTab.value = tab
  // 进度页签不写 ?tab=，保持 /dashboard 干净；对话页签写 collab 供刷新恢复
  replaceQuery({ tab: tab === "collab" ? "collab" : undefined })
}

/** 移动端点击进度卡片：切到「对话」页签并选中该项目 */
function handleMobileProjectSelect(projectId: number) {
  mobileTab.value = "collab"
  replaceQuery({ tab: "collab", projectId: String(projectId) })
}

// 浏览器前进/后退或外部跳转改动 query 时同步页签
watch(() => route.query.tab, (value) => {
  activeTab.value = normalizeTab(value)
  mobileTab.value = normalizeMobileTab(value)
})

onMounted(() => {
  // 健康状态只在桌面端「监控」页签展示，移动端不展示也不额外请求
  if (!isMobile.value) loadHealth()
})

// 视口变化从移动端切回桌面端时补拉健康状态，避免桌面「监控」页签一直显示不可用
watch(isMobile, (mobile) => {
  if (!mobile && !health.value && !healthLoading.value) loadHealth()
})
</script>

<template>
  <div class="app-container">
    <!-- 桌面端：保持原有双页签与两栏布局 -->
    <el-tabs v-if="!isMobile" v-model="activeTab" class="dashboard-tabs" @tab-change="handleTabChange">
      <el-tab-pane label="监控" name="monitor">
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
      </el-tab-pane>

      <el-tab-pane label="进度与对话" name="collab">
        <!-- 只在切到该页签时挂载，避免未看对话时建立 WS 连接 -->
        <div v-if="activeTab === 'collab'" class="collab-layout">
          <el-row :gutter="16">
            <el-col :xs="24" :lg="7">
              <el-card shadow="never" class="progress-card">
                <template #header>
                  <div class="progress-head">
                    <span>项目进度</span>
                    <span class="progress-hint">点击卡片按项目筛选会话</span>
                  </div>
                </template>
                <div class="progress-side">
                  <ProgressCards @project-select="handleProjectSelect" />
                </div>
              </el-card>
            </el-col>
            <el-col :xs="24" :lg="17">
              <CollabPanel class="collab-area" :project-id="projectIdQuery" @project-change="handleProjectChange" />
            </el-col>
          </el-row>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 移动端：进度优先，「进度 / 对话」两页签 -->
    <MobileDashboard
      v-else
      :tab="mobileTab"
      :project-id="projectIdQuery"
      @tab-change="handleMobileTabChange"
      @project-select="handleMobileProjectSelect"
      @project-change="handleProjectChange"
    />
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
.dashboard-tabs {
  :deep(.el-tabs__header) {
    margin-bottom: 16px;
  }
}
.collab-area {
  height: calc(100vh - 260px);
}
.progress-card {
  height: calc(100vh - 260px);
  :deep(.el-card__body) {
    height: calc(100% - 57px);
    padding: 12px;
  }
}
.progress-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  .progress-hint {
    font-size: 12px;
    font-weight: normal;
    color: var(--el-text-color-secondary);
  }
}
.progress-side {
  height: 100%;
  overflow-y: auto;
  // 左侧栏较窄：强制进度卡片单列展示，避免内嵌栅格挤压
  :deep(.el-col) {
    flex: 0 0 100%;
    max-width: 100%;
  }
}

@media (max-width: 1200px) {
  .collab-area,
  .progress-card {
    height: auto;
  }
  .progress-card :deep(.el-card__body) {
    height: auto;
  }
  .progress-side {
    max-height: 420px;
  }
}

// 移动端：收紧页面内边距，把宽度留给进度卡片与对话区
@media (max-width: 991px) {
  .app-container {
    padding: 12px 12px 16px;
  }
}
</style>
