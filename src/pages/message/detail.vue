<script lang="ts" setup>
import type { NotificationDetail } from "@@/apis/notifications/type"
import { markNotificationReadApi, notificationDetailApi } from "@@/apis/notifications"
import { useDevice } from "@@/composables/useDevice"
import { healthTagType, severityTagType } from "@@/utils/format"

/**
 * 消息详情（隐藏页面）
 * - 路由 /message/:id，从消息中心/消息下拉进入
 * - 进入即并行调详情 + 标记已读（markRead 失败不阻塞渲染）
 * - alert 渲染触发原因 / AI 分析 / 建议，system 渲染原文，均附原始 content 折叠
 * - 移动端（isMobile）：内容区铺满单列、去掉卡片边框，字段纵向排列，返回按钮全宽 ≥44px；
 *   桌面端布局与交互保持不变
 */
const route = useRoute()
const router = useRouter()

const { isMobile } = useDevice()

const loading = ref(false)
const failed = ref(false)
const detail = ref<NotificationDetail | null>(null)

const notificationId = computed(() => Number(route.params.id))

// alert 消息的 content 结构（契约 v2：trigger_reason / analysis / recommendations）
const alertContent = computed(() => {
  const c = (detail.value?.content || {}) as {
    trigger_reason?: string
    analysis?: { health_level?: string, summary?: string, issues?: Array<{ severity?: string, message?: string }> }
    recommendations?: string[]
  }
  return c
})

function typeTagType(type: string) {
  return type === "alert" ? "danger" : "warning"
}

function typeLabel(type: string) {
  return type === "alert" ? "告警" : "系统消息"
}

function goBack() {
  router.push("/message")
}

async function load() {
  const id = notificationId.value
  if (!Number.isFinite(id)) {
    failed.value = true
    return
  }
  loading.value = true
  failed.value = false
  detail.value = null
  // 详情成功渲染；标记已读并行发出，失败静默不阻塞展示
  const detailPromise = notificationDetailApi(id)
    .then((data) => {
      detail.value = data
    })
    .catch(() => {
      // 404「消息不存在」等错误已由拦截器统一弹中文提示
      failed.value = true
    })
  const markReadPromise = markNotificationReadApi(id)
    .then(() => {
      // 已读态呈现：未读标记消失
      if (detail.value) detail.value.is_read = true
    })
    .catch(() => {})
  await Promise.all([detailPromise, markReadPromise])
  loading.value = false
}

onMounted(load)

// 同一组件实例在不同消息 id 间跳转时重新加载
watch(() => route.params.id, (nv, ov) => {
  if (nv && nv !== ov && route.path.startsWith("/message/")) load()
})
</script>

<template>
  <div class="app-container" :class="{ 'detail-mobile': isMobile }">
    <el-card v-loading="loading" shadow="never">
      <template #header>
        <div class="card-header">
          <span class="card-title">消息详情</span>
          <el-button size="small" class="back-btn" @click="goBack">
            返回消息中心
          </el-button>
        </div>
      </template>

      <!-- 失败态：404 消息不存在等 -->
      <div v-if="failed" class="empty">
        <el-result icon="warning" title="消息不存在" sub-title="该消息可能已被删除或不存在">
          <template #extra>
            <el-button type="primary" class="back-btn" @click="goBack">
              返回消息中心
            </el-button>
          </template>
        </el-result>
      </div>

      <template v-else-if="detail">
        <div class="msg-item" :class="detail.type">
          <div class="head">
            <el-tag size="small" :type="typeTagType(detail.type)">{{ typeLabel(detail.type) }}</el-tag>
            <el-tag size="small" :type="detail.is_read ? 'info' : 'danger'" :disable-transitions="true">
              {{ detail.is_read ? "已读" : "未读" }}
            </el-tag>
            <span class="time">{{ detail.created_at }}</span>
          </div>

          <!-- 告警消息：触发原因 / AI 分析 / 建议 -->
          <template v-if="detail.type === 'alert'">
            <div class="detail">
              <div class="row">
                <span class="k">触发原因</span>
                <span>{{ alertContent.trigger_reason || "-" }}</span>
              </div>
              <div v-if="alertContent.analysis" class="row">
                <span class="k">AI 分析</span>
                <span>
                  <el-tag size="small" :type="healthTagType(alertContent.analysis.health_level || '')" class="mr6">
                    {{ alertContent.analysis.health_level || "-" }}
                  </el-tag>
                  {{ alertContent.analysis.summary || "" }}
                </span>
              </div>
              <ul v-if="(alertContent.analysis?.issues || []).length" class="issues">
                <li v-for="(it, i) in alertContent.analysis?.issues" :key="i">
                  <el-tag size="small" :type="severityTagType(it.severity || '')" class="mr6">{{ it.severity }}</el-tag>{{ it.message }}
                </li>
              </ul>
              <div v-if="(alertContent.recommendations || []).length" class="row">
                <span class="k">建议</span>
                <ul class="issues">
                  <li v-for="(x, i) in alertContent.recommendations" :key="i">💡 {{ x }}</li>
                </ul>
              </div>
            </div>
          </template>

          <!-- 系统消息：原文 -->
          <div v-else class="detail">
            <div class="row">
              <span class="k">内容</span>
              <span>{{ (detail.content as { text?: string }).text || "-" }}</span>
            </div>
          </div>

          <!-- 原始 content 折叠 -->
          <el-collapse>
            <el-collapse-item title="原始数据" name="raw">
              <pre class="raw">{{ JSON.stringify(detail.content, null, 2) }}</pre>
            </el-collapse-item>
          </el-collapse>
        </div>
      </template>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.mr6 {
  margin-right: 6px;
}
.empty {
  padding: 20px 0;
}
.msg-item {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  padding: 10px 14px;
  &.alert {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 10px;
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

// #region 移动端：全屏单列、按钮与内容适配
.detail-mobile {
  padding: 12px;
  // 去掉卡片边框与内边距，内容铺满可视宽度
  :deep(.el-card) {
    border: none;
    background: transparent;
    box-shadow: none;
  }
  :deep(.el-card__header) {
    padding: 0 0 12px;
    border-bottom: none;
    background: transparent;
  }
  :deep(.el-card__body) {
    padding: 0;
  }
  .card-header {
    flex-wrap: wrap;
    gap: 8px;
  }
  .card-title {
    font-size: 18px;
    font-weight: 600;
  }
  .back-btn {
    flex: 1 1 100%;
    min-height: 44px;
    margin: 0;
  }
  .msg-item {
    padding: 12px;
    .head {
      flex-wrap: wrap;
      row-gap: 6px;
      .time {
        flex: 1 1 100%;
        white-space: normal;
      }
    }
    .detail {
      font-size: 14px;
      .row {
        // 字段纵向排列，长文本不挤压
        flex-direction: column;
        gap: 4px;
        .k {
          white-space: normal;
        }
      }
    }
    .raw {
      max-height: 50vh;
      white-space: pre-wrap;
      word-break: break-all;
    }
  }
}
// #endregion
</style>
