<script lang="ts" setup>
import type { StatusSnapshot } from "@@/apis/monitor/type"
import { useDevice } from "@@/composables/useDevice"
import { fmtUptime } from "@@/utils/format"
import ArcGauge from "./ArcGauge.vue"
import NetworkTraffic from "./NetworkTraffic.vue"

/**
 * 服务器状态总览（SSE status 事件或 /analyze 采集结果）
 * - 桌面端（≥992px）：仪表盘与网络趋势并排、面板双列瀑布流，布局保持不变
 * - 移动端（<992px）：仪表卡片与面板单列堆叠、Top CPU 表格改为卡片行，避免横向溢出
 */
const props = defineProps<{
  status: StatusSnapshot | null
}>()

const { isMobile } = useDevice()

/** 移动端缩小仪表盘画布，给单列卡片留出安全边距 */
const gaugeSize = computed(() => (isMobile.value ? 104 : 132))

/** 采集告警（P1-10：区分“无数据”与“采集能力缺失”） */
const collectionWarnings = computed<string[]>(() => {
  const list = props.status?.collection_warnings
  return Array.isArray(list)
    ? list.filter((item: unknown): item is string => typeof item === "string" && item.length > 0)
    : []
})

/** Top CPU 进程列表（桌面端表格与移动端卡片行共用） */
const topCpu = computed(() => props.status?.processes?.top_cpu || [])

/** 使用率最高的磁盘挂载点 */
const busiestDisk = computed(() => {
  const list = props.status?.disk || []
  if (!list.length) return null
  return list.reduce((a, b) => ((b.usage_pct || 0) > (a.usage_pct || 0) ? b : a))
})

const gauges = computed(() => {
  const s = props.status
  return [
    {
      key: "cpu",
      label: "CPU",
      pct: s?.cpu?.usage_pct || 0,
      sub: `${s?.cpu?.cores || 0} 核 · 负载 ${(s?.cpu?.load_1min ?? 0).toFixed?.(2) ?? s?.cpu?.load_1min ?? 0}`
    },
    {
      key: "memory",
      label: "内存",
      pct: s?.memory?.usage_pct || 0,
      sub: `已用 ${s?.memory?.used_mb ?? 0} MB / 总量 ${s?.memory?.total_mb ?? 0} MB`
    },
    {
      key: "disk",
      label: "磁盘",
      pct: busiestDisk.value?.usage_pct || 0,
      sub: busiestDisk.value
        ? `已用 ${busiestDisk.value.used_mb ?? 0} MB / 总量 ${busiestDisk.value.total_mb ?? 0} MB`
        : "无磁盘数据"
    },
    {
      key: "inode",
      label: "inode 使用率",
      pct: s?.disk_inode?.max_usage_pct || 0,
      sub: "文件索引节点最大使用率"
    }
  ]
})
</script>

<template>
  <div v-if="status" class="status-overview">
    <!-- 主机信息 -->
    <div class="host">
      <div class="host-info">
        <div class="host-name">
          {{ status.host?.hostname || "-" }}
          <el-tag size="small" type="info" class="host-tag">{{ status.host?.ip || "" }}</el-tag>
          <el-tag size="small" type="success" class="host-tag">采样 {{ status.timestamp || "" }}</el-tag>
        </div>
        <div class="host-sub">
          {{ status.host?.os || "" }} · {{ status.host?.kernel || "" }} · {{ status.host?.arch || "" }} · 运行 {{ fmtUptime(status.host?.uptime_sec) }}
        </div>
      </div>
    </div>

    <!-- 采集告警：采集脚本能力缺失时明确提示，不静默显示“无数据” -->
    <el-alert
      v-if="collectionWarnings.length"
      type="warning"
      :closable="false"
      show-icon
      class="collect-warning"
      title="采集告警"
    >
      <div v-for="(warning, index) in collectionWarnings" :key="index">
        {{ warning }}
      </div>
    </el-alert>

    <!-- 圆弧仪表盘与网络趋势 -->
    <div class="metrics-row">
      <div class="gauges">
        <div v-for="g in gauges" :key="g.key" class="gauge-card">
          <ArcGauge :percentage="g.pct" :label="g.label" :sub="g.sub" :size="gaugeSize" />
        </div>
      </div>
      <NetworkTraffic class="network-traffic" :status="status" />
    </div>

    <!-- 面板按列独立排列，高度由内容决定 -->
    <div class="waterfall">
      <div class="waterfall-column">
        <div class="panel">
          <div class="panel-title">磁盘挂载</div>
          <div v-if="status.disk?.length" class="rows disk-rows">
            <div v-for="d in status.disk" :key="d.path" class="row">
              <b>{{ d.path }}</b>
              <span>{{ d.usage_pct }}% · {{ d.used_mb }}/{{ d.total_mb }} MB</span>
            </div>
          </div>
          <el-empty v-else :image-size="40" description="未发现业务挂载（查看采集告警）" />
        </div>
        <div class="panel">
          <div class="panel-title">Top CPU 进程</div>
          <!-- 移动端用卡片行替代表格，避免固定列宽把内容撑出容器 -->
          <div v-if="isMobile" class="cpu-list">
            <div v-for="(p, index) in topCpu" :key="index" class="cpu-item">
              <div class="cpu-name">{{ p.name }}</div>
              <div class="cpu-meta">
                <span>PID {{ p.pid }}</span>
                <span>CPU {{ p.cpu_pct }}%</span>
                <span>MEM {{ p.mem_pct }}%</span>
              </div>
            </div>
            <el-empty v-if="!topCpu.length" :image-size="40" description="采集脚本未返回进程数据（查看采集告警）" />
          </div>
          <el-table v-else :data="topCpu" size="small" border empty-text="采集脚本未返回进程数据（查看采集告警）">
            <el-table-column prop="name" label="进程" />
            <el-table-column prop="pid" label="PID" width="80" />
            <el-table-column label="CPU" width="90">
              <template #default="{ row }">{{ row.cpu_pct }}%</template>
            </el-table-column>
            <el-table-column label="MEM" width="90">
              <template #default="{ row }">{{ row.mem_pct }}%</template>
            </el-table-column>
          </el-table>
        </div>
      </div>
      <div class="waterfall-column">
        <div class="panel">
          <div class="panel-title">关键服务</div>
          <div v-if="Object.keys(status.services || {}).length" class="rows">
            <div v-for="(val, key) in status.services" :key="key" class="row">
              <b>{{ key }}</b>
              <el-tag size="small" :type="val === 'active' ? 'success' : val === 'inactive' ? 'danger' : 'info'">{{ val }}</el-tag>
            </div>
          </div>
          <el-empty v-else :image-size="40" description="未采集到服务状态（查看采集告警）" />
        </div>
        <div class="panel">
          <div class="panel-title">来源 IP TOP5</div>
          <div v-if="status.security?.top_source_ips?.length" class="rows">
            <div v-for="x in status.security.top_source_ips" :key="x.ip" class="row">
              <b>{{ x.ip }}</b>
              <span>{{ x.count }} 连接</span>
            </div>
          </div>
          <el-empty v-else :image-size="40" description="暂无外部连接（查看采集告警）" />
        </div>
      </div>
    </div>
  </div>
  <el-empty v-else description="等待 SSE 推送：服务器状态每 5 秒自动更新" />
</template>

<style lang="scss" scoped>
.status-overview {
  .collect-warning {
    margin-bottom: 14px;
  }
  .host {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 10px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    margin-bottom: 16px;
    .host-name {
      font-size: 17px;
      font-weight: 650;
      .host-tag {
        margin-left: 8px;
        font-weight: 400;
      }
    }
    .host-sub {
      margin-top: 4px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
  .metrics-row {
    display: flex;
    align-items: stretch;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 18px;
  }
  .gauges {
    flex: 2 1 650px;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-around;
    gap: 12px;
  }
  .network-traffic {
    flex: 1 1 300px;
    min-width: 0;
  }
  .gauge-card {
    flex: 1 1 160px;
    max-width: 240px;
    display: flex;
    justify-content: center;
    align-items: center;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 12px;
    padding: 14px 8px 12px;
    background: var(--el-fill-color-extra-light);
  }
  .kv {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 6px 18px;
    font-size: 12.5px;
    > div {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 8px;
      border-radius: 6px;
      background: var(--el-fill-color-light);
      span:first-child {
        color: var(--el-text-color-secondary);
        white-space: nowrap;
      }
      .break {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  }
  .waterfall {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    margin-top: 14px;
  }
  .panel {
    margin-bottom: 12px;
    .panel-title {
      font-size: 13px;
      color: var(--el-text-color-secondary);
      margin-bottom: 6px;
    }
    .rows {
      border: 1px solid var(--el-border-color-lighter);
      border-radius: 8px;
      overflow: hidden;
      .row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 7px 12px;
        font-size: 12.5px;
        &:not(:last-child) {
          border-bottom: 1px solid var(--el-border-color-lighter);
        }
        span {
          color: var(--el-text-color-secondary);
        }
      }
    }
    .disk-rows .row {
      padding: 0 12px;
      margin-top: 7px;
      margin-bottom: 7px;
    }
  }
  // 移动端 Top CPU：表格改为可换行的卡片行
  .cpu-list {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    overflow: hidden;
    .cpu-item {
      box-sizing: border-box;
      min-height: 44px;
      padding: 8px 12px;
      &:not(:last-child) {
        border-bottom: 1px solid var(--el-border-color-lighter);
      }
    }
    .cpu-name {
      font-size: 13px;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .cpu-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      margin-top: 4px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
  // 移动端（<992px）：概览卡片与面板单列堆叠，降低触摸与溢出风险
  @media (max-width: 991px) {
    .host {
      flex-direction: column;
      gap: 6px;
    }
    .host-name {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 15px;
      line-height: 1.5;
      overflow-wrap: anywhere;
      .host-tag {
        margin-left: 0;
      }
    }
    .host-sub {
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
    .metrics-row {
      flex-direction: column;
      gap: 12px;
    }
    .gauges {
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
    }
    .gauge-card {
      flex: 0 0 auto;
      max-width: 100%;
      min-height: 44px;
      padding: 10px 8px;
    }
    .network-traffic {
      flex: 0 0 auto;
      width: 100%;
    }
    .waterfall {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
    .rows .row {
      flex-wrap: wrap;
      gap: 4px 8px;
      min-height: 44px;
      b {
        overflow-wrap: anywhere;
      }
    }
  }
}
</style>
