<script lang="ts" setup>
import type { EventDeliveryItem, PlatformEventItem } from "@@/apis/platform/type"
import { getPlatformEventDeliveriesApi, listPlatformEventsApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"

/**
 * 事件中心页（P1-07）
 * - 入口：/monitor/event-center（权限 events:view，admin 兼容）
 * - 数据：GET /v1/platform/events?type=&status=&project_id=&limit=&offset=
 *   详情抽屉调 GET /v1/platform/events/{event_id}/deliveries 查看 claim/ack 状态
 * - 展示：事件类型 / namespace / 项目 / 仓库 / 资源 / 发生时间 / 投递汇总
 * - 错误由拦截器统一提示，页面只维护 loading / 失败态与分页
 * - 移动端（<992px）：表格改单列卡片，筛选区纵向排列，按钮 ≥44px
 */

const { isMobile } = useDevice()

const PAGE_SIZE = 20

const loading = ref(false)

const failed = ref(false)

const items = ref<PlatformEventItem[]>([])

const total = ref(0)

const page = ref(1)

const filters = reactive({
  type: "",
  status: "",
  project_id: undefined as number | undefined
})

const detailVisible = ref(false)

const activeEvent = ref<PlatformEventItem | null>(null)

const deliveriesLoading = ref(false)

const deliveriesFailed = ref(false)

const deliveries = ref<EventDeliveryItem[]>([])

/** 投递状态展示 */
function deliveryMeta(status: string) {
  const map: Record<string, { text: string, type: "info" | "warning" | "success" | "danger" }> = {
    pending: { text: "待投递", type: "info" },
    claimed: { text: "已领取", type: "warning" },
    acked: { text: "已确认", type: "success" },
    failed: { text: "失败", type: "danger" }
  }
  return map[status] ?? { text: status || "未知", type: "info" as const }
}

/** 事件列表行内的投递汇总文案（后端未返回计数时显示 —） */
function deliverySummary(event: PlatformEventItem) {
  if (typeof event.delivery_count !== "number") {
    return "—"
  }
  const acked = Number(event.acked_count) || 0
  const failedCount = Number(event.failed_count) || 0
  return `${acked}/${event.delivery_count}${failedCount ? `（失败 ${failedCount}）` : ""}`
}

/** 资源展示：#kind number */
function resourceText(event: PlatformEventItem) {
  if (!event.resource_kind && event.resource_number === null) {
    return "—"
  }
  return `${event.resource_kind || "resource"}${event.resource_number !== null && event.resource_number !== undefined ? ` #${event.resource_number}` : ""}`
}

/** 规范化投递出参：兼容数组与 {total, items} */
function normalizeDeliveries(res: Awaited<ReturnType<typeof getPlatformEventDeliveriesApi>>) {
  return Array.isArray(res) ? res : (res.items ?? [])
}

async function load() {
  loading.value = true
  failed.value = false
  try {
    const res = await listPlatformEventsApi({
      type: filters.type.trim() || undefined,
      status: filters.status || undefined,
      project_id: filters.project_id || undefined,
      limit: PAGE_SIZE,
      offset: (page.value - 1) * PAGE_SIZE
    })
    items.value = res.items ?? []
    total.value = Number(res.total) || 0
  } catch {
    // 拦截器已自动弹错；清空列表展示失败态与重试
    items.value = []
    total.value = 0
    failed.value = true
  } finally {
    loading.value = false
  }
}

async function loadDeliveries(eventId: string) {
  deliveriesLoading.value = true
  deliveriesFailed.value = false
  deliveries.value = []
  try {
    const res = await getPlatformEventDeliveriesApi(eventId)
    deliveries.value = normalizeDeliveries(res)
  } catch {
    // 拦截器已自动弹错；抽屉内展示失败态与重试
    deliveriesFailed.value = true
  } finally {
    deliveriesLoading.value = false
  }
}

function search() {
  page.value = 1
  load()
}

function reset() {
  filters.type = ""
  filters.status = ""
  filters.project_id = undefined
  search()
}

function onPageChange(next: number) {
  page.value = next
  load()
}

function openDetail(row: PlatformEventItem) {
  activeEvent.value = row
  detailVisible.value = true
  loadDeliveries(row.event_id)
}

onMounted(() => load())
</script>

<template>
  <div class="app-container event-page">
    <el-card shadow="never">
      <template #header>
        <div class="page-header">
          <span class="page-title">事件中心</span>
          <el-button size="small" :loading="loading" @click="load()">
            刷新
          </el-button>
        </div>
      </template>

      <el-form :model="filters" :label-position="isMobile ? 'top' : 'right'" label-width="80px" class="filter-form" @submit.prevent>
        <el-form-item label="事件类型">
          <el-input v-model="filters.type" clearable placeholder="如 github.pr.merged" />
        </el-form-item>
        <el-form-item label="投递状态">
          <el-select v-model="filters.status" clearable placeholder="全部">
            <el-option label="待投递" value="pending" />
            <el-option label="已领取" value="claimed" />
            <el-option label="已确认" value="acked" />
            <el-option label="失败" value="failed" />
          </el-select>
        </el-form-item>
        <el-form-item label="项目 ID">
          <el-input-number v-model="filters.project_id" :min="1" :controls="false" placeholder="可选" class="full-width" />
        </el-form-item>
        <el-form-item class="filter-actions">
          <el-button type="primary" :loading="loading" @click="search">
            查询
          </el-button>
          <el-button :disabled="loading" @click="reset">
            重置
          </el-button>
        </el-form-item>
      </el-form>

      <el-alert
        v-if="failed && !loading"
        type="error"
        :closable="false"
        show-icon
        title="事件列表加载失败"
        class="state-alert"
      >
        <el-button link type="primary" @click="load()">
          重试
        </el-button>
      </el-alert>

      <!-- 桌面端：表格 -->
      <el-table
        v-if="!isMobile"
        v-loading="loading"
        :data="items"
        border
        row-key="event_id"
        @row-click="openDetail"
      >
        <el-table-column prop="type" label="事件类型" min-width="200" show-overflow-tooltip />
        <el-table-column prop="namespace" label="命名空间" width="110" />
        <el-table-column label="项目 / 仓库" min-width="180">
          <template #default="{ row }">
            <span>{{ row.project_id ?? "—" }}</span>
            <span v-if="row.repo_full_name" class="text-secondary"> · {{ row.repo_full_name }}</span>
          </template>
        </el-table-column>
        <el-table-column label="资源" min-width="130">
          <template #default="{ row }">
            {{ resourceText(row as PlatformEventItem) }}
          </template>
        </el-table-column>
        <el-table-column label="发生时间" min-width="170">
          <template #default="{ row }">
            {{ formatDateTime(row.occurred_at) }}
          </template>
        </el-table-column>
        <el-table-column label="投递（ack/总数）" min-width="140">
          <template #default="{ row }">
            {{ deliverySummary(row as PlatformEventItem) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="openDetail(row as PlatformEventItem)">
              详情
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 移动端：单列卡片 -->
      <div v-else v-loading="loading" class="mobile-list">
        <el-empty v-if="!loading && !items.length" description="暂无事件" :image-size="90" />
        <div v-for="event in items" :key="event.event_id" class="mobile-card" @click="openDetail(event)">
          <div class="mobile-card-head">
            <span class="mobile-card-title">{{ event.type || "—" }}</span>
            <el-tag size="small" type="info">
              {{ event.namespace || "—" }}
            </el-tag>
          </div>
          <div class="mobile-card-meta">
            <span>项目 {{ event.project_id ?? "—" }}</span>
            <span v-if="event.repo_full_name">{{ event.repo_full_name }}</span>
          </div>
          <div class="mobile-card-meta">
            <span>{{ resourceText(event) }}</span>
            <span>{{ formatDateTime(event.occurred_at) }}</span>
          </div>
          <div class="mobile-card-meta">
            <span>投递 {{ deliverySummary(event) }}</span>
          </div>
        </div>
      </div>

      <div v-if="total > PAGE_SIZE" class="pager">
        <el-pagination
          :current-page="page"
          :page-size="PAGE_SIZE"
          :total="total"
          layout="prev, pager, next"
          background
          @current-change="onPageChange"
        />
      </div>
    </el-card>

    <!-- 事件详情 + 投递状态 -->
    <el-drawer v-model="detailVisible" title="事件详情" :size="isMobile ? '100%' : '680px'">
      <template v-if="activeEvent">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="事件 ID">
            {{ activeEvent.event_id }}
          </el-descriptions-item>
          <el-descriptions-item label="事件类型">
            {{ activeEvent.type || "—" }}
          </el-descriptions-item>
          <el-descriptions-item label="命名空间">
            {{ activeEvent.namespace || "—" }}
          </el-descriptions-item>
          <el-descriptions-item label="项目 / 仓库">
            {{ activeEvent.project_id ?? "—" }}{{ activeEvent.repo_full_name ? ` · ${activeEvent.repo_full_name}` : "" }}
          </el-descriptions-item>
          <el-descriptions-item label="资源">
            {{ resourceText(activeEvent) }}
          </el-descriptions-item>
          <el-descriptions-item label="发生时间">
            {{ formatDateTime(activeEvent.occurred_at) }}
          </el-descriptions-item>
        </el-descriptions>

        <h3 class="detail-title">
          投递状态
        </h3>
        <el-alert
          v-if="deliveriesFailed && !deliveriesLoading"
          type="error"
          :closable="false"
          show-icon
          title="投递明细加载失败"
          class="state-alert"
        >
          <el-button link type="primary" @click="loadDeliveries(activeEvent.event_id)">
            重试
          </el-button>
        </el-alert>

        <el-table v-if="!isMobile" v-loading="deliveriesLoading" :data="deliveries" border size="small">
          <el-table-column prop="subscription_id" label="订阅 ID" min-width="160" show-overflow-tooltip />
          <el-table-column prop="box_id" label="盒子 ID" min-width="150" show-overflow-tooltip />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="deliveryMeta((row as EventDeliveryItem).status).type">
                {{ deliveryMeta((row as EventDeliveryItem).status).text }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="领取时间" min-width="160">
            <template #default="{ row }">
              {{ row.claimed_at ? formatDateTime(row.claimed_at) : "—" }}
            </template>
          </el-table-column>
          <el-table-column label="确认时间" min-width="160">
            <template #default="{ row }">
              {{ row.acked_at ? formatDateTime(row.acked_at) : "—" }}
            </template>
          </el-table-column>
        </el-table>

        <div v-else v-loading="deliveriesLoading" class="mobile-list">
          <el-empty v-if="!deliveriesLoading && !deliveries.length" description="暂无投递记录" :image-size="80" />
          <div v-for="delivery in deliveries" :key="`${delivery.event_id}-${delivery.subscription_id}`" class="mobile-card">
            <div class="mobile-card-head">
              <span class="mobile-card-title">{{ delivery.subscription_id }}</span>
              <el-tag size="small" :type="deliveryMeta(delivery.status).type">
                {{ deliveryMeta(delivery.status).text }}
              </el-tag>
            </div>
            <div class="mobile-card-meta">
              <span>{{ delivery.box_id }}</span>
            </div>
            <div class="mobile-card-meta">
              <span>领取 {{ delivery.claimed_at ? formatDateTime(delivery.claimed_at) : "—" }}</span>
              <span>确认 {{ delivery.acked_at ? formatDateTime(delivery.acked_at) : "—" }}</span>
            </div>
          </div>
        </div>

        <h3 class="detail-title">
          事件负载
        </h3>
        <pre class="detail-json">{{ activeEvent.payload ? JSON.stringify(activeEvent.payload, null, 2) : "—" }}</pre>
      </template>
    </el-drawer>
  </div>
</template>

<style lang="scss" scoped>
.event-page {
  min-width: 0;
}
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.page-title {
  font-weight: 600;
}
.filter-form {
  display: flex;
  flex-wrap: wrap;
  gap: 0 12px;
  margin-bottom: 4px;
  :deep(.el-form-item) {
    margin-bottom: 12px;
  }
  :deep(.el-input),
  :deep(.el-select) {
    width: 200px;
  }
}
.filter-actions {
  margin-left: auto;
}
.state-alert {
  margin-bottom: 12px;
}
.full-width {
  width: 100%;
}
.text-secondary {
  color: var(--el-text-color-secondary);
}
.mobile-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.mobile-card {
  padding: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
}
.mobile-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mobile-card-title {
  font-weight: 600;
  word-break: break-all;
}
.mobile-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
.detail-title {
  margin: 16px 0 8px;
  font-size: 14px;
}
.detail-json {
  padding: 12px;
  margin: 0;
  overflow-x: auto;
  font-size: 12px;
  line-height: 1.6;
  background: var(--el-fill-color-lighter);
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 991px) {
  .filter-form {
    flex-direction: column;
    :deep(.el-input),
    :deep(.el-select) {
      width: 100%;
    }
  }
  .filter-actions {
    margin-left: 0;
  }
  .filter-actions :deep(.el-form-item__content) {
    display: flex;
    gap: 8px;
  }
  .filter-actions :deep(.el-button) {
    flex: 1;
    min-height: 44px;
  }
  .pager {
    justify-content: center;
  }
}
</style>
