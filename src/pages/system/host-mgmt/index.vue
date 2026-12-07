<script lang="ts" setup>
import type { CreateHostRegisterTokenResponseData, HostItem } from "@@/apis/platform/type"
import { createHostRegisterTokenApi, drainPlatformHostApi, listPlatformHostsApi } from "@@/apis/platform"
import { useDevice } from "@@/composables/useDevice"
import { formatDateTime } from "@@/utils/datetime"
import { barColor } from "@@/utils/format"
import HostDetailDrawer from "./components/HostDetailDrawer.vue"
import { formatGb, formatMb, hostStatusMap, percentOf } from "./utils"

/**
 * 主机管理（系统管理 → 主机管理）
 * - 入口：/system/host-mgmt（meta.permissions: ["hosts"]）
 * - 数据：GET /v1/platform/hosts 全量列表；详情与盒子来自 GET /v1/platform/hosts/{host_id}
 * - 能力：主机列表（资源指标 / 状态 / 心跳）、主机详情与本机盒子、盒子日志/资源抽屉、
 *   一次性注册令牌（权限 host:token）、排空（权限 host:drain，二次确认）
 * - 错误提示由拦截器统一弹出；页面 catch 只维护 loading/失败态，不静默吞错
 * - 桌面端（>=992px）：表格 + 行点击打开详情抽屉
 * - 移动端（isMobile）：表格转单列卡片（资源指标同样展示进度条），详情/排空按钮 ≥44px
 */
const { isMobile } = useDevice()

// #region 主机列表
const loading = ref(false)

/** 非静默加载失败标记：展示失败态与重试入口 */
const failed = ref(false)

const hosts = ref<HostItem[]>([])

/** 拉取主机列表；silent 为 true 时用于操作成功后的静默重拉（不显示 loading，失败保留旧数据） */
async function load(silent = false) {
  if (!silent) {
    loading.value = true
    failed.value = false
  }
  try {
    hosts.value = await listPlatformHostsApi()
  } catch {
    // 拦截器已自动弹错；非静默失败清空列表并展示重试，静默刷新失败保留旧数据
    if (!silent) {
      hosts.value = []
      failed.value = true
    }
  } finally {
    loading.value = false
  }
}
// #endregion

// #region 主机详情抽屉
const detailVisible = ref(false)

const detailHostId = ref("")

const detailRef = ref<InstanceType<typeof HostDetailDrawer>>()

function openDetail(host: HostItem) {
  detailHostId.value = host.host_id
  detailVisible.value = true
}
// #endregion

// #region 排空主机
/** 正在排空的主机 ID（同一时间只允许一个排空操作） */
const drainingHostId = ref<string | null>(null)

async function drainHost(host: HostItem) {
  try {
    await ElMessageBox.confirm(
      `确定将主机「${host.host_name}」排空？排空后该主机不再接受新盒子，已有盒子保持不变。`,
      "排空主机",
      { type: "warning", confirmButtonText: "排空", cancelButtonText: "取消" }
    )
  } catch {
    // 用户取消二次确认，不做任何请求
    return
  }
  drainingHostId.value = host.host_id
  try {
    await drainPlatformHostApi(host.host_id, { drain: true })
    ElMessage.success("主机已进入排空状态")
    await load(true)
    // 详情抽屉正打开同一主机时同步刷新状态
    if (detailVisible.value && detailHostId.value === host.host_id) {
      detailRef.value?.reload()
    }
  } catch {
    // 拦截器已自动弹错（如 409 主机状态不允许）；列表状态保持不变
  } finally {
    drainingHostId.value = null
  }
}
// #endregion

// #region 注册令牌
const tokenVisible = ref(false)

const tokenLoading = ref(false)

/** 备注（可选），仅用于生成时区分令牌用途 */
const tokenNote = ref("")

/** 一次性令牌：只在本次弹窗展示，关闭后清空 */
const tokenData = ref<CreateHostRegisterTokenResponseData | null>(null)

function openTokenDialog() {
  tokenNote.value = ""
  tokenData.value = null
  tokenVisible.value = true
}

async function generateToken() {
  tokenLoading.value = true
  try {
    const note = tokenNote.value.trim()
    tokenData.value = await createHostRegisterTokenApi(note ? { note } : {})
    ElMessage.success("注册令牌已生成")
  } catch {
    // 拦截器已自动弹错；保留备注输入，用户可重试
  } finally {
    tokenLoading.value = false
  }
}

/** 关闭弹窗即丢弃令牌，避免离开后仍可查看 */
function resetTokenDialog() {
  tokenData.value = null
  tokenNote.value = ""
}

/** 复制令牌；优先 Clipboard API，非安全上下文回退 execCommand */
async function copyToken() {
  if (!tokenData.value) {
    return
  }
  const text = tokenData.value.bootstrap_token
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      const ta = document.createElement("textarea")
      ta.value = text
      ta.style.position = "fixed"
      ta.style.opacity = "0"
      document.body.appendChild(ta)
      ta.select()
      document.execCommand("copy")
      document.body.removeChild(ta)
    }
    ElMessage.success("已复制")
  } catch {
    ElMessage.error("复制失败，请手动复制")
  }
}
// #endregion

onMounted(() => load())
</script>

<template>
  <div class="app-container">
    <!-- 桌面端：表格 + 行点击详情 -->
    <el-card v-if="!isMobile" shadow="never">
      <template #header>
        <div class="card-header">
          <span>主机管理</span>
          <div>
            <el-button v-permission="['host:token']" type="primary" size="small" @click="openTokenDialog">
              生成注册令牌
            </el-button>
            <el-button size="small" :loading="loading" @click="load()">
              刷新
            </el-button>
          </div>
        </div>
      </template>

      <el-table
        v-if="loading || hosts.length"
        v-loading="loading"
        :data="hosts"
        border
        @row-click="openDetail"
      >
        <el-table-column label="主机" min-width="190">
          <template #default="{ row }">
            <div class="host-name">
              {{ row.host_name }}
            </div>
            <div class="host-id">
              {{ row.host_id }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="hostStatusMap[(row as HostItem).status].type">
              {{ hostStatusMap[(row as HostItem).status].text }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="系统 / 架构" min-width="130">
          <template #default="{ row }">
            {{ row.os }} / {{ row.arch }}
          </template>
        </el-table-column>
        <el-table-column label="CPU" min-width="150">
          <template #default="{ row }">
            <el-progress
              :percentage="percentOf(row.used_cpu_cores, row.total_cpu_cores)"
              :stroke-width="6"
              :show-text="false"
              :color="barColor(percentOf(row.used_cpu_cores, row.total_cpu_cores))"
            />
            <div class="metric-text">
              {{ row.used_cpu_cores }} / {{ row.total_cpu_cores }} 核
            </div>
          </template>
        </el-table-column>
        <el-table-column label="内存" min-width="180">
          <template #default="{ row }">
            <el-progress
              :percentage="percentOf(row.used_memory_mb, row.total_memory_mb)"
              :stroke-width="6"
              :show-text="false"
              :color="barColor(percentOf(row.used_memory_mb, row.total_memory_mb))"
            />
            <div class="metric-text">
              {{ formatMb(row.used_memory_mb) }} / {{ formatMb(row.total_memory_mb) }}
            </div>
            <div class="metric-text">
              可用 {{ formatMb(row.available_memory_mb) }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="磁盘" min-width="160">
          <template #default="{ row }">
            <el-progress
              :percentage="percentOf(row.total_disk_gb - row.available_disk_gb, row.total_disk_gb)"
              :stroke-width="6"
              :show-text="false"
              :color="barColor(percentOf(row.total_disk_gb - row.available_disk_gb, row.total_disk_gb))"
            />
            <div class="metric-text">
              可用 {{ formatGb(row.available_disk_gb) }} / {{ formatGb(row.total_disk_gb) }}
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="box_count" label="盒子数" width="80" align="center" />
        <el-table-column label="最后心跳" min-width="160">
          <template #default="{ row }">
            {{ formatDateTime(row.last_heartbeat_at) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="140" fixed="right">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click.stop="openDetail(row as HostItem)">
              详情
            </el-button>
            <el-button
              v-permission="['host:drain']"
              size="small"
              link
              type="danger"
              :disabled="row.status === 'draining' || drainingHostId !== null"
              @click.stop="drainHost(row as HostItem)"
            >
              {{ row.status === "draining" ? "排空中" : "排空" }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-empty v-else-if="failed" description="加载失败，请稍后重试">
        <el-button type="primary" @click="load()">
          重试
        </el-button>
      </el-empty>
      <el-empty v-else description="暂无主机" />

      <div class="tips">
        主机状态由最近心跳维护，离线判定由后端负责；排空后主机停止接受新盒子，已有盒子不受影响。
      </div>
    </el-card>

    <!-- 移动端：单列卡片 -->
    <div v-else class="host-mobile">
      <div class="mobile-head">
        <h2 class="mobile-title">
          主机管理
        </h2>
        <span class="mobile-count">共 {{ hosts.length }} 台</span>
      </div>

      <div class="mobile-ops">
        <el-button v-permission="['host:token']" type="primary" class="mobile-op-btn" @click="openTokenDialog">
          生成注册令牌
        </el-button>
        <el-button class="mobile-op-btn" :loading="loading" @click="load()">
          刷新
        </el-button>
      </div>

      <template v-if="loading">
        <div v-for="n in 2" :key="n" class="mobile-card">
          <el-skeleton :rows="4" animated />
        </div>
      </template>
      <el-empty v-else-if="failed" description="加载失败，请稍后重试" :image-size="90">
        <el-button type="primary" @click="load()">
          重试
        </el-button>
      </el-empty>
      <el-empty v-else-if="!hosts.length" description="暂无主机" :image-size="90" />
      <template v-else>
        <div v-for="host in hosts" :key="host.host_id" class="mobile-card" @click="openDetail(host)">
          <div class="mobile-card-head">
            <span class="mobile-card-title">{{ host.host_name }}</span>
            <el-tag size="small" :type="hostStatusMap[host.status].type">
              {{ hostStatusMap[host.status].text }}
            </el-tag>
          </div>
          <div class="mobile-card-sub">
            {{ host.host_id }}
          </div>

          <div class="mobile-metrics">
            <div class="mobile-metric">
              <div class="mobile-metric-label">
                <span>CPU</span>
                <span>{{ host.used_cpu_cores }} / {{ host.total_cpu_cores }} 核</span>
              </div>
              <el-progress
                :percentage="percentOf(host.used_cpu_cores, host.total_cpu_cores)"
                :stroke-width="6"
                :show-text="false"
                :color="barColor(percentOf(host.used_cpu_cores, host.total_cpu_cores))"
              />
            </div>
            <div class="mobile-metric">
              <div class="mobile-metric-label">
                <span>内存</span>
                <span>{{ formatMb(host.used_memory_mb) }} / {{ formatMb(host.total_memory_mb) }}</span>
              </div>
              <el-progress
                :percentage="percentOf(host.used_memory_mb, host.total_memory_mb)"
                :stroke-width="6"
                :show-text="false"
                :color="barColor(percentOf(host.used_memory_mb, host.total_memory_mb))"
              />
              <div class="mobile-metric-note">
                可用 {{ formatMb(host.available_memory_mb) }}
              </div>
            </div>
            <div class="mobile-metric">
              <div class="mobile-metric-label">
                <span>磁盘</span>
                <span>可用 {{ formatGb(host.available_disk_gb) }} / {{ formatGb(host.total_disk_gb) }}</span>
              </div>
              <el-progress
                :percentage="percentOf(host.total_disk_gb - host.available_disk_gb, host.total_disk_gb)"
                :stroke-width="6"
                :show-text="false"
                :color="barColor(percentOf(host.total_disk_gb - host.available_disk_gb, host.total_disk_gb))"
              />
            </div>
          </div>

          <div class="mobile-card-meta">
            <span>{{ host.os }} / {{ host.arch }}</span>
            <span>盒子 {{ host.box_count }}</span>
            <span>心跳 {{ formatDateTime(host.last_heartbeat_at) }}</span>
          </div>

          <div class="mobile-card-actions" @click.stop>
            <el-button class="mobile-card-btn" @click="openDetail(host)">
              详情
            </el-button>
            <el-button
              v-permission="['host:drain']"
              class="mobile-card-btn"
              type="danger"
              plain
              :disabled="host.status === 'draining' || drainingHostId !== null"
              @click="drainHost(host)"
            >
              {{ host.status === "draining" ? "排空中" : "排空" }}
            </el-button>
          </div>
        </div>
      </template>

      <div class="tips">
        主机状态由最近心跳维护，离线判定由后端负责；排空后主机停止接受新盒子，已有盒子不受影响。
      </div>
    </div>

    <!-- 主机详情抽屉（含本机盒子与盒子日志/资源抽屉）；盒子删除成功后静默刷新列表（盒子数） -->
    <HostDetailDrawer ref="detailRef" v-model="detailVisible" :host-id="detailHostId" @changed="load(true)" />

    <!-- 生成一次性注册令牌 -->
    <el-dialog
      v-model="tokenVisible"
      title="生成主机注册令牌"
      :width="isMobile ? '100%' : '520px'"
      :fullscreen="isMobile"
      destroy-on-close
      class="host-token-dialog"
      @closed="resetTokenDialog"
    >
      <template v-if="!tokenData">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="令牌仅用于新主机接入平台，有效期内一次性使用。"
        />
        <el-form :label-position="isMobile ? 'top' : 'right'" label-width="100px" class="token-form">
          <el-form-item label="备注">
            <el-input v-model="tokenNote" maxlength="64" clearable placeholder="选填，例如：GPU 节点 A" />
          </el-form-item>
        </el-form>
      </template>
      <template v-else>
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          title="请立即保存令牌，关闭弹窗后无法再次查看。"
        />
        <div class="token-block">
          <code class="token-value">{{ tokenData.bootstrap_token }}</code>
          <el-button type="primary" plain class="token-copy" @click="copyToken">
            复制
          </el-button>
        </div>
        <div class="token-expire">
          <div>过期时间：{{ formatDateTime(tokenData.expires_at) }}</div>
          <div class="token-expire-raw">
            expires_at：{{ tokenData.expires_at }}
          </div>
        </div>
      </template>

      <template #footer>
        <div class="dialog-footer">
          <el-button @click="tokenVisible = false">
            {{ tokenData ? "关闭" : "取消" }}
          </el-button>
          <el-button v-if="!tokenData" type="primary" :loading="tokenLoading" @click="generateToken">
            生成令牌
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.host-name {
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.host-id {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  overflow-wrap: anywhere;
}
.metric-text {
  margin-top: 2px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.tips {
  margin-top: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

:deep(.el-table__row) {
  cursor: pointer;
}

// #region 移动端
.host-mobile {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
}
.mobile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mobile-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.mobile-count {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.mobile-ops {
  display: flex;
  gap: 8px;
}
// 触摸目标 ≥44px，按钮均分一行
.mobile-op-btn {
  flex: 1;
  min-height: 44px;
  margin: 0;
}
.mobile-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
}
.mobile-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mobile-card-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.mobile-card-sub {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  overflow-wrap: anywhere;
}
.mobile-metrics {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.mobile-metric-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.mobile-metric-note {
  margin-top: 2px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.mobile-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.mobile-card-actions {
  display: flex;
  gap: 8px;
}
.mobile-card-btn {
  flex: 1;
  min-height: 44px;
  margin: 0;
}
// #endregion

// 令牌展示：等宽换行，避免横向溢出
.token-form {
  margin-top: 12px;
}
.token-block {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 12px;
  padding: 10px;
  background: var(--el-fill-color-light);
  border-radius: 8px;
}
.token-value {
  flex: 1;
  font-family: Consolas, Monaco, "Courier New", monospace;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-primary);
  overflow-wrap: anywhere;
}
.token-copy {
  flex-shrink: 0;
}
.token-expire {
  margin-top: 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.token-expire-raw {
  margin-top: 2px;
  font-family: Consolas, Monaco, "Courier New", monospace;
  overflow-wrap: anywhere;
}

// 全屏弹窗（移动端）：头尾固定，仅表单主体滚动
:global(.host-token-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.host-token-dialog.is-fullscreen .el-dialog__header),
:global(.host-token-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.host-token-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

@media (max-width: 991px) {
  :global(.host-token-dialog .el-input__wrapper) {
    min-height: 44px;
  }
  .dialog-footer {
    display: flex;
    gap: 8px;
    .el-button {
      flex: 1;
      min-height: 44px;
      margin: 0;
    }
  }
}
</style>
