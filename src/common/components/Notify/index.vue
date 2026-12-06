<script lang="ts" setup>
import type { NotificationItem } from "@@/apis/notifications/type"
import { notificationsApi, unreadCountApi } from "@@/apis/notifications"
import { useDevice } from "@@/composables/useDevice"
import { Bell, Close } from "@element-plus/icons-vue"
import { useSseStore } from "@/pinia/stores/sse"
import NotifyPanel from "./NotifyPanel.vue"

/**
 * 右上角消息按钮
 * - 桌面端：el-popover 下拉展示后端最新 10 条通知（类型标签 + 摘要 + 时间 + 未读态）
 * - 移动端（isMobile）：点击铃铛打开全屏抽屉（el-drawer，不离开当前页），列表内容复用 NotifyPanel；
 *   点击具体消息关闭抽屉后进入详情页，底部提供「查看通知历史」
 * - 点击具体消息进入详情页 /message/{id}（进入即标记已读，已读只发生在详情页）
 * - 徽标：SSE alert/system 到达本地自增，面板打开时按 unread-count 校准；打开面板不再一键清零
 */
const router = useRouter()

const { isMobile } = useDevice()

const sseStore = useSseStore()

/** 下拉 / 抽屉里的最新通知列表 */
const list = ref<NotificationItem[]>([])

const loading = ref(false)

/** 未读徽标数（SSE 到达本地自增 + 面板打开时校准） */
const badge = ref(0)

/** 桌面下拉面板宽度 */
const popoverWidth = 360

/** 移动端全屏抽屉是否展开 */
const mobileVisible = ref(false)

/** 面板里最多展示的条数 */
const PANEL_LIMIT = 10

// SSE alert/system 到达时本地自增徽标（sse store 只读，仅观察其消息列表长度变化）
const sseCount = computed(() => sseStore.entries.length + sseStore.alerts.length)
watch(sseCount, (nv, ov) => {
  if (nv > ov) badge.value += nv - ov
})

/** 面板打开：加载最新 10 条 + 按后端校准未读数 */
function handleOpen() {
  loadList()
  calibrateBadge()
}

/** 移动端点击铃铛：打开全屏抽屉并加载最新通知 */
function openMobile() {
  mobileVisible.value = true
  handleOpen()
}

/** 加载最新 10 条通知 */
async function loadList() {
  loading.value = true
  try {
    const data = await notificationsApi({ limit: PANEL_LIMIT })
    list.value = data.list
  } catch {
    // 错误提示已由拦截器统一弹出，这里只清空列表
    list.value = []
  } finally {
    loading.value = false
  }
}

/** 按后端 unread-count 校准徽标（失败静默，保留本地计数） */
async function calibrateBadge() {
  try {
    badge.value = (await unreadCountApi()).count
  } catch {}
}

/** 点击具体消息 → 详情页（详情页进入即标记已读） */
function goDetail(item: NotificationItem) {
  router.push(`/message/${item.id}`)
}

/** 移动端抽屉内点击消息：先关闭抽屉再跳转，避免返回时抽屉仍展开 */
function handleMobileSelect(item: NotificationItem) {
  mobileVisible.value = false
  goDetail(item)
}

/** 查看通知历史 → 消息列表页 */
function goHistory() {
  router.push("/message")
}

/** 移动端抽屉内查看历史：先关闭抽屉再跳转 */
function handleMobileHistory() {
  mobileVisible.value = false
  goHistory()
}
</script>

<template>
  <div class="notify">
    <!-- 桌面端：保持原有下拉 -->
    <el-popover v-if="!isMobile" placement="bottom" :width="popoverWidth" trigger="click" @show="handleOpen">
      <template #reference>
        <el-badge :value="badge" :max="99" :hidden="badge === 0">
          <el-tooltip effect="dark" content="消息中心" placement="bottom">
            <el-icon :size="20">
              <Bell />
            </el-icon>
          </el-tooltip>
        </el-badge>
      </template>
      <template #default>
        <div class="notify-title">
          消息
        </div>
        <NotifyPanel :list="list" :loading="loading" height="360px" @select="goDetail" @history="goHistory" />
      </template>
    </el-popover>

    <!-- 移动端：铃铛触发全屏抽屉，不离开当前页 -->
    <template v-else>
      <div class="notify-mobile-trigger" @click="openMobile">
        <el-badge :value="badge" :max="99" :hidden="badge === 0">
          <el-icon :size="20">
            <Bell />
          </el-icon>
        </el-badge>
      </div>
      <el-drawer
        v-model="mobileVisible"
        direction="btt"
        size="100%"
        :with-header="false"
        append-to-body
        class="notify-drawer"
        modal-class="notify-drawer-mask"
      >
        <div class="notify-mobile">
          <div class="notify-mobile-head">
            <span class="notify-mobile-title">消息</span>
            <el-button text class="notify-mobile-close" aria-label="关闭" @click="mobileVisible = false">
              <el-icon :size="22">
                <Close />
              </el-icon>
            </el-button>
          </div>
          <NotifyPanel
            class="notify-mobile-panel"
            :list="list"
            :loading="loading"
            :show-history="false"
            height="calc(100vh - 190px)"
            @select="handleMobileSelect"
            @history="handleMobileHistory"
          />
          <div class="notify-mobile-footer">
            <el-button class="notify-mobile-history" @click="handleMobileHistory">
              查看通知历史
            </el-button>
          </div>
        </div>
      </el-drawer>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.notify-title {
  font-size: 14px;
  font-weight: 600;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color);
}

// 移动端铃铛：与导航栏 44px 触摸目标（导航栏 .right-menu-item 已限制为 44px）保持一致
.notify-mobile-trigger {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  cursor: pointer;
}

// 全屏抽屉内容：顶部标题 + 可滚动列表 + 底部历史入口，适配刘海与底部安全区
.notify-mobile {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding-top: env(safe-area-inset-top);
  padding-bottom: env(safe-area-inset-bottom);
}
.notify-mobile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color);
}
.notify-mobile-title {
  font-size: 17px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.notify-mobile-close {
  width: 44px;
  height: 44px;
  margin: 0;
}
.notify-mobile-panel {
  flex: 1;
  min-height: 0;
}
.notify-mobile-footer {
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color);
}
.notify-mobile-history {
  width: 100%;
  min-height: 44px;
  margin: 0;
}
</style>
