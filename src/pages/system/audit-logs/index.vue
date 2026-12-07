<script lang="ts" setup>
import type { AuditLogItem } from "@@/apis/platform/type"
import { listAuditLogsApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"

/**
 * 审计日志页（P1-07）
 * - 入口：/system/audit-logs（权限 audit:view，admin 兼容）
 * - 数据：GET /v1/platform/audit-logs?actor=&action=&target_type=&result=&start=&end=&limit=&offset=
 * - 展示：操作者 / 动作 / 目标 / 结果 / IP / 时间；行点击打开详情抽屉查看已脱敏 detail
 * - 错误由拦截器统一提示，页面只维护 loading / 失败态与分页
 * - 移动端（<992px）：表格改单列卡片，筛选区纵向排列，按钮 ≥44px
 */

const { isMobile } = useDevice()

const PAGE_SIZE = 20

const loading = ref(false)

const failed = ref(false)

const items = ref<AuditLogItem[]>([])

const total = ref(0)

const page = ref(1)

/** 筛选条件（提交时深拷贝，避免输入即触发查询） */
const filters = reactive({
  actor: "",
  action: "",
  target_type: "",
  result: "",
  start: "",
  end: ""
})

const detailVisible = ref(false)

const activeLog = ref<AuditLogItem | null>(null)

/** 结果标签配色 */
function resultMeta(result: string) {
  return result === "failed"
    ? { text: "失败", type: "danger" as const }
    : { text: "成功", type: "success" as const }
}

/** detail 格式化：空对象显示 —，其余 JSON 缩进展示 */
function detailText(detail: Record<string, unknown> | null) {
  if (!detail || !Object.keys(detail).length) {
    return "—"
  }
  try {
    return JSON.stringify(detail, null, 2)
  } catch {
    return String(detail)
  }
}

async function load() {
  loading.value = true
  failed.value = false
  try {
    const res = await listAuditLogsApi({
      actor: filters.actor.trim() || undefined,
      action: filters.action.trim() || undefined,
      target_type: filters.target_type.trim() || undefined,
      result: filters.result || undefined,
      start: filters.start || undefined,
      end: filters.end || undefined,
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

/** 查询：回到第 1 页 */
function search() {
  page.value = 1
  load()
}

/** 重置筛选并重新查询 */
function reset() {
  filters.actor = ""
  filters.action = ""
  filters.target_type = ""
  filters.result = ""
  filters.start = ""
  filters.end = ""
  search()
}

function onPageChange(next: number) {
  page.value = next
  load()
}

function openDetail(row: AuditLogItem) {
  activeLog.value = row
  detailVisible.value = true
}

onMounted(() => load())
</script>

<template>
  <div class="app-container audit-page">
    <el-card shadow="never">
      <template #header>
        <div class="page-header">
          <span class="page-title">审计日志</span>
          <el-button size="small" :loading="loading" @click="load()">
            刷新
          </el-button>
        </div>
      </template>

      <!-- 筛选区 -->
      <el-form :model="filters" :label-position="isMobile ? 'top' : 'right'" label-width="80px" class="filter-form" @submit.prevent>
        <el-form-item label="操作者">
          <el-input v-model="filters.actor" clearable placeholder="用户名" />
        </el-form-item>
        <el-form-item label="动作">
          <el-input v-model="filters.action" clearable placeholder="如 project.start" />
        </el-form-item>
        <el-form-item label="目标类型">
          <el-input v-model="filters.target_type" clearable placeholder="如 project" />
        </el-form-item>
        <el-form-item label="结果">
          <el-select v-model="filters.result" clearable placeholder="全部">
            <el-option label="成功" value="success" />
            <el-option label="失败" value="failed" />
          </el-select>
        </el-form-item>
        <el-form-item label="开始时间">
          <el-date-picker
            v-model="filters.start"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss"
            placeholder="可选"
            class="full-width"
          />
        </el-form-item>
        <el-form-item label="结束时间">
          <el-date-picker
            v-model="filters.end"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss"
            placeholder="可选"
            class="full-width"
          />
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
        title="审计日志加载失败"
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
        @row-click="openDetail"
      >
        <el-table-column prop="actor" label="操作者" min-width="120" show-overflow-tooltip />
        <el-table-column prop="action" label="动作" min-width="160" show-overflow-tooltip />
        <el-table-column label="目标" min-width="150">
          <template #default="{ row }">
            {{ row.target_type || "—" }}{{ row.target_id ? ` / ${row.target_id}` : "" }}
          </template>
        </el-table-column>
        <el-table-column label="结果" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="resultMeta(row.result).type">
              {{ resultMeta(row.result).text }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="ip" label="来源 IP" min-width="130" show-overflow-tooltip />
        <el-table-column label="时间" min-width="170">
          <template #default="{ row }">
            {{ formatDateTime(row.created_at) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="openDetail(row as AuditLogItem)">
              详情
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 移动端：单列卡片 -->
      <div v-else v-loading="loading" class="mobile-list">
        <el-empty v-if="!loading && !items.length" description="暂无审计日志" :image-size="90" />
        <div v-for="log in items" :key="log.id" class="mobile-card" @click="openDetail(log)">
          <div class="mobile-card-head">
            <span class="mobile-card-title">{{ log.action || "—" }}</span>
            <el-tag size="small" :type="resultMeta(log.result).type">
              {{ resultMeta(log.result).text }}
            </el-tag>
          </div>
          <div class="mobile-card-meta">
            <span>操作者 {{ log.actor || "—" }}</span>
            <span>{{ log.target_type || "—" }}{{ log.target_id ? ` / ${log.target_id}` : "" }}</span>
          </div>
          <div class="mobile-card-meta">
            <span>{{ log.ip || "—" }}</span>
            <span>{{ formatDateTime(log.created_at) }}</span>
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

    <!-- 详情抽屉 -->
    <el-drawer v-model="detailVisible" title="审计详情" :size="isMobile ? '100%' : '560px'">
      <template v-if="activeLog">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="ID">
            {{ activeLog.id }}
          </el-descriptions-item>
          <el-descriptions-item label="操作者">
            {{ activeLog.actor || "—" }}
          </el-descriptions-item>
          <el-descriptions-item label="动作">
            {{ activeLog.action || "—" }}
          </el-descriptions-item>
          <el-descriptions-item label="目标">
            {{ activeLog.target_type || "—" }}{{ activeLog.target_id ? ` / ${activeLog.target_id}` : "" }}
          </el-descriptions-item>
          <el-descriptions-item label="结果">
            <el-tag size="small" :type="resultMeta(activeLog.result).type">
              {{ resultMeta(activeLog.result).text }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="来源 IP">
            {{ activeLog.ip || "—" }}
          </el-descriptions-item>
          <el-descriptions-item label="时间">
            {{ formatDateTime(activeLog.created_at) }}
          </el-descriptions-item>
        </el-descriptions>
        <h3 class="detail-title">
          明细（已脱敏）
        </h3>
        <pre class="detail-json">{{ detailText(activeLog.detail) }}</pre>
      </template>
    </el-drawer>
  </div>
</template>

<style lang="scss" scoped>
.audit-page {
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
    width: 180px;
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
    :deep(.el-button) {
      flex: 1;
      min-height: 44px;
    }
  }
  .filter-actions :deep(.el-form-item__content) {
    display: flex;
    gap: 8px;
  }
  .pager {
    justify-content: center;
  }
}
</style>
