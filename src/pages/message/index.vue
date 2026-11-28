<script lang="ts" setup>
import type { SseLogEntry } from "@/pinia/stores/sse"
import { healthTagType, severityTagType } from "@@/utils/format"
import { messageBrief, useSseStore } from "@/pinia/stores/sse"

/**
 * 消息中心（隐藏页面）
 * - 入口：右上角消息按钮面板中的具体消息 / 查看通知历史
 * - 内容：告警 + 系统消息（SSE 产生的 connected 事件不入此列表）
 * - 历史消息来自前端内存（本次会话），后续对接后端接口后可持久化
 */
const sseStore = useSseStore()

const { allMessages } = storeToRefs(sseStore)

type FilterType = "all" | "alert" | "system"

const filter = ref<FilterType>("all")

const filtered = computed(() =>
  filter.value === "all" ? allMessages.value : allMessages.value.filter(m => m.type === filter.value)
)

const counts = computed(() => ({
  all: allMessages.value.length,
  alert: allMessages.value.filter(m => m.type === "alert").length,
  system: allMessages.value.filter(m => m.type === "system").length
}))

function typeTagType(type: string) {
  return type === "alert" ? "danger" : "warning"
}

function typeLabel(type: string) {
  return type === "alert" ? "告警" : "系统消息"
}

function triggerText(data: any): string {
  const d = data || {}
  const snap = d.snapshot || {}
  const list = d.triggers || snap.triggers || []
  const parts = list.map((t: any) => (typeof t === "string" ? t : t.reason || t.message || t.type || JSON.stringify(t)))
  return parts.join("；") || "服务器指标异常"
}

function handleClear() {
  ElMessageBox.confirm("确定清空全部消息记录？", "提示", { type: "warning" }).then(() => {
    sseStore.clearAll()
    ElMessage.success("已清空")
  }).catch(() => {})
}

onMounted(() => sseStore.markRead())
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <template #header>
        <div class="card-header">
          <span>
            消息中心
            <el-tag size="small" type="danger" class="ml8" :disable-transitions="true">{{ counts.alert }} 告警</el-tag>
            <el-tag size="small" type="warning" :disable-transitions="true">{{ counts.system }} 系统消息</el-tag>
          </span>
          <div class="ops">
            <el-radio-group v-model="filter" size="small">
              <el-radio-button value="all">全部（{{ counts.all }}）</el-radio-button>
              <el-radio-button value="alert">告警</el-radio-button>
              <el-radio-button value="system">系统消息</el-radio-button>
            </el-radio-group>
            <el-button size="small" :disabled="!counts.all" @click="handleClear">清空</el-button>
          </div>
        </div>
      </template>

      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="消息为本次会话内实时产生（告警 + 系统消息），刷新页面后将重新积累；接入后端历史接口后可持久化保存。"
        class="mb12"
      />

      <div v-if="!filtered.length" class="empty">
        <el-empty description="暂无消息" />
      </div>

      <div v-for="entry in filtered" :key="entry.id" class="msg-item" :class="entry.type">
        <div class="head">
          <el-tag size="small" :type="typeTagType(entry.type)">{{ typeLabel(entry.type) }}</el-tag>
          <span class="brief">{{ messageBrief(entry) }}</span>
          <span class="time">{{ entry.time }}</span>
        </div>

        <!-- 告警详情 -->
        <template v-if="entry.type === 'alert'">
          <div class="detail">
            <div class="row">
              <span class="k">触发原因</span>
              <span>{{ triggerText(entry.data) }}</span>
            </div>
            <div v-if="entry.data?.analysis" class="row">
              <span class="k">AI 分析</span>
              <span>
                <el-tag size="small" :type="healthTagType(entry.data.analysis.health_level)" class="mr6">
                  {{ entry.data.analysis.health_level || "-" }}
                </el-tag>
                {{ entry.data.analysis.summary || "" }}
              </span>
            </div>
            <ul v-if="(entry.data?.analysis?.issues || []).length" class="issues">
              <li v-for="(it, i) in entry.data.analysis.issues" :key="i">
                <el-tag size="small" :type="severityTagType(it.severity)" class="mr6">{{ it.severity }}</el-tag>{{ it.message }}
              </li>
            </ul>
            <ul v-if="(entry.data?.analysis?.recommendations || []).length" class="issues">
              <li v-for="(x, i) in entry.data.analysis.recommendations" :key="i">💡 {{ x }}</li>
            </ul>
          </div>
          <el-collapse>
            <el-collapse-item title="原始数据" name="raw">
              <pre class="raw">{{ JSON.stringify(entry.data, null, 2) }}</pre>
            </el-collapse-item>
          </el-collapse>
        </template>

        <!-- 系统消息：可展开原始数据 -->
        <el-collapse v-else>
          <el-collapse-item title="原始数据" name="raw">
            <pre class="raw">{{ JSON.stringify(entry.data, null, 2) }}</pre>
          </el-collapse-item>
        </el-collapse>
      </div>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  .ops {
    display: flex;
    align-items: center;
    gap: 8px;
  }
}
.ml8 {
  margin-left: 8px;
}
.mr6 {
  margin-right: 6px;
}
.mb12 {
  margin-bottom: 12px;
}
.empty {
  padding: 20px 0;
}
.msg-item {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  padding: 10px 14px;
  margin-bottom: 10px;
  &.alert {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 10px;
    .brief {
      flex: 1;
      font-size: 13.5px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .time {
      font-size: 12px;
      color: var(--el-text-color-secondary);
      white-space: nowrap;
    }
  }
  .detail {
    margin-top: 8px;
    font-size: 13px;
    .row {
      display: flex;
      gap: 8px;
      margin-bottom: 6px;
      .k {
        color: var(--el-text-color-secondary);
        white-space: nowrap;
      }
    }
    .issues {
      margin: 4px 0;
      padding-left: 18px;
      li {
        margin-bottom: 4px;
      }
    }
  }
  .raw {
    max-height: 300px;
    overflow: auto;
    font-size: 11px;
    background: var(--el-fill-color-light);
    padding: 8px;
    border-radius: 6px;
  }
}
</style>
