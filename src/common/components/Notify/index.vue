<script lang="ts" setup>
import { Bell } from "@element-plus/icons-vue"
import { messageBrief, useSseStore } from "@/pinia/stores/sse"

/**
 * 右上角消息按钮
 * - 静态的 通知/消息/待办 列表已删除，后续对接后端接口
 * - 当前展示本次会话的实时消息（告警 + 系统消息）
 * - 点击具体消息或「查看通知历史」跳转到隐藏页面 /message（消息中心）
 */
const router = useRouter()

const sseStore = useSseStore()

const { unread, allMessages } = storeToRefs(sseStore)

/** 面板宽度 */
const popoverWidth = 360

/** 面板里最多展示的条数 */
const PANEL_LIMIT = 10

const recent = computed(() => allMessages.value.slice(0, PANEL_LIMIT))

function typeTagType(type: string) {
  return type === "alert" ? "danger" : "warning"
}

function typeLabel(type: string) {
  return type === "alert" ? "告警" : "系统消息"
}

/** 点击具体消息 → 消息中心 */
function goMessage() {
  router.push("/message")
}
</script>

<template>
  <div class="notify">
    <el-popover placement="bottom" :width="popoverWidth" trigger="click" @before-leave="sseStore.markRead()">
      <template #reference>
        <el-badge :value="unread" :max="99" :hidden="unread === 0">
          <el-tooltip effect="dark" content="消息中心" placement="bottom">
            <el-icon :size="20">
              <Bell />
            </el-icon>
          </el-tooltip>
        </el-badge>
      </template>
      <template #default>
        <div class="notify-title">消息</div>
        <el-scrollbar height="360px">
          <div v-if="!recent.length" class="notify-empty">
            <el-empty :image-size="60" description="暂无消息" />
          </div>
          <div
            v-for="entry in recent"
            :key="entry.id"
            class="notify-item"
            :class="entry.type"
            @click="goMessage"
          >
            <div class="item-head">
              <el-tag size="small" :type="typeTagType(entry.type)">{{ typeLabel(entry.type) }}</el-tag>
              <span class="item-time">{{ entry.time }}</span>
            </div>
            <div class="item-brief">{{ messageBrief(entry) }}</div>
          </div>
        </el-scrollbar>
        <div class="notify-history">
          <el-button link @click="goMessage">
            查看通知历史
          </el-button>
        </div>
      </template>
    </el-popover>
  </div>
</template>

<style lang="scss" scoped>
.notify-title {
  font-size: 14px;
  font-weight: 600;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color);
}
.notify-empty {
  padding: 16px 0;
}
.notify-item {
  padding: 8px 6px;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.2s;
  &:hover {
    background-color: var(--el-fill-color-light);
  }
  &.alert {
    border-left: 3px solid var(--el-color-danger);
  }
  .item-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    .item-time {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
  .item-brief {
    margin-top: 4px;
    font-size: 12.5px;
    color: var(--el-text-color-regular);
    line-height: 1.5;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
}
.notify-history {
  text-align: center;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color);
}
</style>
