<script lang="ts" setup>
import type { BoxBrief, HostDetailItem } from "@@/apis/platform/type"
import { deleteBoxApi, getPlatformHostApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"
import { barColor } from "@@/utils/format"
import { checkPermission } from "@@/utils/permission"
import { boxStateMap, formatCpu, formatGb, formatMb, hostStatusMap, percentOf } from "../utils"
import BoxLogsDrawer from "./BoxLogsDrawer.vue"
import BoxStatsDrawer from "./BoxStatsDrawer.vue"

/**
 * 主机详情抽屉
 * - 入口：主机管理列表行点击或「详情」按钮
 * - 接口：GET /v1/platform/hosts/{host_id}（主机完整指标 + 本机盒子 BoxBrief 列表）
 * - 盒子行可打开「日志」「资源」抽屉（分别调 /logs、/stats）
 * - 已销毁（destroyed）的盒子可删除（权限 host:box_delete，二次确认后调 DELETE /v1/platform/boxes/{box_id}）
 * - 失败由拦截器统一弹错，本组件维护失败态并提供重试；对外暴露 reload 供排空后刷新
 */
const props = defineProps<{
  /** 抽屉显隐 */
  modelValue: boolean
  /** 目标主机 ID（抽屉关闭时可为空） */
  hostId?: string
}>()

const emit = defineEmits<{
  "update:modelValue": [value: boolean]
  /** 盒子删除成功（父页面据此刷新主机列表，如 box_count） */
  "changed": []
}>()

const { isMobile } = useDevice()

const visible = computed({
  get: () => props.modelValue,
  set: value => emit("update:modelValue", value)
})

const loading = ref(false)

const failed = ref(false)

const detail = ref<HostDetailItem | null>(null)

/** 运行中盒子（后端 5.1.6 已过滤 destroyed；旧后端可能仍混在一起，这里兜底过滤） */
const activeBoxes = computed(() => (detail.value?.boxes ?? []).filter(box => box.state !== "destroyed"))

/** 历史盒子（优先取后端 history_boxes，旧后端从 boxes 中过滤 destroyed） */
const historyBoxes = computed(() => detail.value?.history_boxes ?? (detail.value?.boxes ?? []).filter(box => box.state === "destroyed"))

/** 运行中盒子数（优先使用后端 active_box_count） */
const activeBoxCount = computed(() => detail.value?.active_box_count ?? activeBoxes.value.length)

/** 历史盒子数 */
const historyBoxCount = computed(() => detail.value?.history_box_count ?? historyBoxes.value.length)

async function load() {
  if (!props.hostId) {
    return
  }
  loading.value = true
  failed.value = false
  try {
    detail.value = await getPlatformHostApi(props.hostId)
  } catch {
    // 拦截器已自动弹错；保留旧数据并展示失败态重试
    failed.value = true
  } finally {
    loading.value = false
  }
}

// 打开时加载；关闭时清空，避免下次打开闪现旧主机数据
watch(visible, (open) => {
  if (open) {
    load()
  } else {
    detail.value = null
    failed.value = false
  }
})

// 同一抽屉内切换主机（理论上由父组件先关再开，此处兜底）
watch(() => props.hostId, () => {
  if (visible.value) {
    load()
  }
})

// 盒子日志 / 资源抽屉
const logsVisible = ref(false)

const statsVisible = ref(false)

const activeBoxId = ref("")

function openBoxLogs(box: BoxBrief) {
  activeBoxId.value = box.box_id
  logsVisible.value = true
}

function openBoxStats(box: BoxBrief) {
  activeBoxId.value = box.box_id
  statsVisible.value = true
}

// #region 删除已销毁的盒子
/** 删除权限（host:box_delete）；无权限时不展示删除入口 */
const canDeleteBox = computed(() => checkPermission(["host:box_delete"]))

/** 正在删除的盒子 ID（同一时间只允许一个删除操作） */
const deletingBoxId = ref<string | null>(null)

/**
 * 删除已销毁的盒子
 * - 仅 destroyed 状态展示入口（模板侧限制），此处再做一次兜底判断
 * - 二次确认提示不可恢复；409（非 destroyed）/ 403（无权限）由拦截器统一提示，不额外吞错
 * - 成功后重拉主机详情，主机指标与盒子列表同步刷新
 */
async function deleteBox(box: BoxBrief) {
  if (box.state !== "destroyed") {
    return
  }
  try {
    await ElMessageBox.confirm(
      `确定删除盒子「${box.box_id}」？删除后记录不可恢复。`,
      "删除盒子",
      { type: "warning", confirmButtonText: "删除", cancelButtonText: "取消" }
    )
  } catch {
    // 用户取消二次确认，不做任何请求
    return
  }
  deletingBoxId.value = box.box_id
  try {
    await deleteBoxApi(box.box_id)
    ElMessage.success("盒子已删除")
    // 先重拉本抽屉的主机详情与盒子列表，再通知父页面刷新主机列表（盒子数）
    await load()
    emit("changed")
  } catch {
    // 拦截器已自动弹错（如 403 无权限、409 非 destroyed）；保留当前列表
  } finally {
    deletingBoxId.value = null
  }
}
// #endregion

// 供父组件在排空成功后刷新当前详情
defineExpose({ reload: load })
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="detail ? `主机详情 - ${detail.host_name}` : '主机详情'"
    :size="isMobile ? '100%' : '720px'"
  >
    <div v-loading="loading" class="detail-body">
      <el-alert
        v-if="failed && !loading"
        type="error"
        :closable="false"
        class="detail-failed"
      >
        <template #title>
          主机详情加载失败
          <el-button link type="primary" @click="load()">
            重试
          </el-button>
        </template>
      </el-alert>

      <template v-if="detail">
        <el-descriptions :column="1" border class="detail-desc">
          <el-descriptions-item label="主机">
            {{ detail.host_name }}
            <span class="text-secondary">（{{ detail.host_id }}）</span>
          </el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag size="small" :type="hostStatusMap[detail.status].type">
              {{ hostStatusMap[detail.status].text }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="系统 / 架构">
            {{ detail.os }} / {{ detail.arch }}
          </el-descriptions-item>
          <el-descriptions-item label="agent / Docker 版本">
            {{ detail.agent_version }} / {{ detail.docker_version }}
          </el-descriptions-item>
          <el-descriptions-item label="CPU">
            <div class="stat-line">
              <el-progress
                class="stat-progress"
                :percentage="percentOf(detail.used_cpu_cores, detail.total_cpu_cores)"
                :stroke-width="8"
                :show-text="false"
                :color="barColor(percentOf(detail.used_cpu_cores, detail.total_cpu_cores))"
              />
              <span class="stat-value">{{ formatCpu(detail.used_cpu_cores) }} / {{ detail.total_cpu_cores }} 核</span>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="内存">
            <div class="stat-line">
              <el-progress
                class="stat-progress"
                :percentage="percentOf(detail.used_memory_mb, detail.total_memory_mb)"
                :stroke-width="8"
                :show-text="false"
                :color="barColor(percentOf(detail.used_memory_mb, detail.total_memory_mb))"
              />
              <span class="stat-value">{{ formatMb(detail.used_memory_mb) }} / {{ formatMb(detail.total_memory_mb) }}（可用 {{ formatMb(detail.available_memory_mb) }}，已扣除预留）</span>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="磁盘">
            <div class="stat-line">
              <el-progress
                class="stat-progress"
                :percentage="percentOf(detail.total_disk_gb - detail.available_disk_gb, detail.total_disk_gb)"
                :stroke-width="8"
                :show-text="false"
                :color="barColor(percentOf(detail.total_disk_gb - detail.available_disk_gb, detail.total_disk_gb))"
              />
              <span class="stat-value">可用 {{ formatGb(detail.available_disk_gb) }} / {{ formatGb(detail.total_disk_gb) }}</span>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="盒子数">
            运行中 {{ activeBoxCount }} / 历史 {{ historyBoxCount }}
          </el-descriptions-item>
          <el-descriptions-item label="最后心跳">
            {{ formatDateTime(detail.last_heartbeat_at) }}
          </el-descriptions-item>
        </el-descriptions>

        <h3 class="box-title">
          运行中盒子（{{ activeBoxCount }}）
        </h3>

        <el-table v-if="!isMobile && activeBoxes.length" :data="activeBoxes" border size="small">
          <el-table-column prop="box_id" label="盒子 ID" min-width="200" show-overflow-tooltip />
          <el-table-column prop="project_id" label="项目 ID" width="90" />
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="boxStateMap[(row as BoxBrief).state].type">
                {{ boxStateMap[(row as BoxBrief).state].text }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="generation" label="代次" width="70" />
          <el-table-column label="内存" width="100">
            <template #default="{ row }">
              {{ formatMb((row as BoxBrief).memory_mb) }}
            </template>
          </el-table-column>
          <el-table-column label="CPU" width="80">
            <template #default="{ row }">
              {{ (row as BoxBrief).cpu_cores }} 核
            </template>
          </el-table-column>
          <el-table-column label="操作" width="170" fixed="right">
            <template #default="{ row }">
              <el-button size="small" link type="primary" @click="openBoxLogs(row as BoxBrief)">
                日志
              </el-button>
              <el-button size="small" link type="warning" @click="openBoxStats(row as BoxBrief)">
                资源
              </el-button>
              <el-button
                v-if="canDeleteBox && (row as BoxBrief).state === 'destroyed'"
                size="small"
                link
                type="danger"
                :loading="deletingBoxId === (row as BoxBrief).box_id"
                @click="deleteBox(row as BoxBrief)"
              >
                删除
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div v-else-if="isMobile && activeBoxes.length" class="box-cards">
          <div v-for="box in activeBoxes" :key="box.box_id" class="box-card">
            <div class="box-card-head">
              <span class="box-card-id">{{ box.box_id }}</span>
              <el-tag size="small" :type="boxStateMap[box.state].type">
                {{ boxStateMap[box.state].text }}
              </el-tag>
            </div>
            <div class="box-card-meta">
              项目 {{ box.project_id }} · 代次 {{ box.generation }} · {{ formatMb(box.memory_mb) }} · {{ box.cpu_cores }} 核
            </div>
            <div class="box-card-actions">
              <el-button class="box-card-btn" @click="openBoxLogs(box)">
                日志
              </el-button>
              <el-button class="box-card-btn" @click="openBoxStats(box)">
                资源
              </el-button>
              <el-button
                v-if="canDeleteBox && box.state === 'destroyed'"
                class="box-card-btn"
                type="danger"
                plain
                :loading="deletingBoxId === box.box_id"
                @click="deleteBox(box)"
              >
                删除
              </el-button>
            </div>
          </div>
        </div>

        <el-empty v-else :image-size="80" description="本机暂无盒子" />

        <!-- 历史盒子（已销毁）折叠区：不与运行中盒子混在同一计数 -->
        <el-collapse v-if="historyBoxCount" class="history-collapse">
          <el-collapse-item :title="`历史盒子（${historyBoxCount}）`" name="history">
            <el-table v-if="!isMobile" :data="historyBoxes" border size="small">
              <el-table-column prop="box_id" label="盒子 ID" min-width="200" show-overflow-tooltip />
              <el-table-column prop="project_id" label="项目 ID" width="90" />
              <el-table-column label="状态" width="90">
                <template #default="{ row }">
                  <el-tag size="small" :type="boxStateMap[(row as BoxBrief).state].type">
                    {{ boxStateMap[(row as BoxBrief).state].text }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="generation" label="代次" width="70" />
              <el-table-column label="内存" width="100">
                <template #default="{ row }">
                  {{ formatMb((row as BoxBrief).memory_mb) }}
                </template>
              </el-table-column>
              <el-table-column label="操作" width="100" fixed="right">
                <template #default="{ row }">
                  <el-button
                    v-if="canDeleteBox"
                    size="small"
                    link
                    type="danger"
                    :loading="deletingBoxId === (row as BoxBrief).box_id"
                    @click="deleteBox(row as BoxBrief)"
                  >
                    删除
                  </el-button>
                </template>
              </el-table-column>
            </el-table>

            <div v-else class="box-cards">
              <div v-for="box in historyBoxes" :key="box.box_id" class="box-card">
                <div class="box-card-head">
                  <span class="box-card-id">{{ box.box_id }}</span>
                  <el-tag size="small" :type="boxStateMap[box.state].type">
                    {{ boxStateMap[box.state].text }}
                  </el-tag>
                </div>
                <div class="box-card-meta">
                  项目 {{ box.project_id }} · 代次 {{ box.generation }} · {{ formatMb(box.memory_mb) }}
                </div>
                <div class="box-card-actions">
                  <el-button
                    v-if="canDeleteBox"
                    class="box-card-btn"
                    type="danger"
                    plain
                    :loading="deletingBoxId === box.box_id"
                    @click="deleteBox(box)"
                  >
                    删除
                  </el-button>
                </div>
              </div>
            </div>
          </el-collapse-item>
        </el-collapse>
      </template>
    </div>

    <!-- 盒子日志 / 资源抽屉（append-to-body 叠加在主抽屉之上） -->
    <BoxLogsDrawer v-model="logsVisible" :box-id="activeBoxId" />
    <BoxStatsDrawer v-model="statsVisible" :box-id="activeBoxId" />
  </el-drawer>
</template>

<style lang="scss" scoped>
.detail-body {
  min-height: 200px;
}
.detail-failed {
  margin-bottom: 12px;
}
.detail-desc {
  margin-bottom: 20px;
}
.text-secondary {
  color: var(--el-text-color-secondary);
}
.stat-line {
  display: flex;
  align-items: center;
  gap: 10px;
}
.stat-progress {
  flex: 1;
  min-width: 80px;
}
.stat-value {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.box-title {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.history-collapse {
  margin-top: 14px;
}
.box-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.box-card {
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
}
.box-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.box-card-id {
  font-family: Consolas, Monaco, "Courier New", monospace;
  font-size: 12px;
  color: var(--el-text-color-primary);
  overflow-wrap: anywhere;
}
.box-card-meta {
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.box-card-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.box-card-btn {
  flex: 1;
  min-height: 44px;
  margin: 0;
}
</style>
