<script lang="ts" setup>
/**
 * 首页移动端（<992px 由 useDevice().isMobile 判定）
 * - 入口：dashboard/index.vue 在 isMobile 时渲染本组件；桌面端仍使用原「监控 / 进度与对话」双页签
 * - 页签：「进度」（默认，进度优先）/「对话」；「对话」页签按需挂载，避免未看对话时建立 WS 连接
 * - 首屏：项目进度卡片单列（复用 collab/ProgressCards，不修改其实现）+「实时监测」入口卡片
 * - 交互：点击进度卡片由宿主切到「对话」页签并选中该项目；项目筛选仍由父组件同步到 URL ?projectId=
 * - 复用：对话区直接挂载 collab/CollabPanel（只读复用），移动端单列、随页面滚动
 */
import { ArrowRight, Odometer } from "@element-plus/icons-vue"
import CollabPanel from "./collab/CollabPanel.vue"
import ProgressCards from "./collab/ProgressCards.vue"

const props = defineProps<{
  /** 当前激活页签（父组件与 URL ?tab= 同步） */
  tab: "progress" | "collab"
  /** 当前项目筛选 ID（来自 URL ?projectId=，不传=全部项目） */
  projectId?: number
}>()

const emit = defineEmits<{
  /** 页签切换（父组件写回 URL，空值删除 ?tab=） */
  tabChange: [tab: "progress" | "collab"]
  /** 点击进度卡片：宿主切到「对话」页签并选中该项目 */
  projectSelect: [projectId: number]
  /** 对话区切换项目筛选（父组件同步到 URL） */
  projectChange: [projectId: number | undefined]
}>()

const router = useRouter()

/** 页签名与数据类型对齐，未知值回退到「进度」 */
function handleTabChange(name: string | number) {
  emit("tabChange", name === "collab" ? "collab" : "progress")
}

function handleProjectSelect(projectId: number) {
  emit("projectSelect", projectId)
}

function handleProjectChange(projectId: number | undefined) {
  emit("projectChange", projectId)
}

/** 「实时监测」入口：复用既有实时监测页，不新增路由 */
function openRealtime() {
  router.push("/monitor/realtime")
}
</script>

<template>
  <el-tabs :model-value="props.tab" class="mobile-tabs" @update:model-value="handleTabChange">
    <el-tab-pane label="进度" name="progress">
      <div class="mobile-progress">
        <!-- 进度优先：首屏即为项目进度卡片（单列），点击卡片切到「对话」页签 -->
        <div class="section-head">
          <span class="section-title">项目进度</span>
          <span class="section-hint">点击卡片查看该项目对话</span>
        </div>
        <ProgressCards class="progress-list" @project-select="handleProjectSelect" />

        <!-- 实时监测入口卡片：进入 /monitor/realtime -->
        <el-card shadow="hover" class="realtime-card" @click="openRealtime">
          <div class="realtime-body">
            <el-icon class="realtime-icon" :size="22">
              <Odometer />
            </el-icon>
            <div class="realtime-text">
              <div class="realtime-title">
                实时监测
              </div>
              <div class="realtime-desc">
                服务器状态与告警（SSE 每 5 秒推送）
              </div>
            </div>
            <el-icon class="realtime-arrow" :size="16">
              <ArrowRight />
            </el-icon>
          </div>
        </el-card>
      </div>
    </el-tab-pane>

    <el-tab-pane label="对话" name="collab">
      <!-- 只在切到该页签时挂载，避免未看对话时建立 WS 连接 -->
      <div v-if="props.tab === 'collab'" class="mobile-collab">
        <CollabPanel :project-id="props.projectId" @project-change="handleProjectChange" />
      </div>
    </el-tab-pane>
  </el-tabs>
</template>

<style lang="scss" scoped>
.mobile-tabs {
  :deep(.el-tabs__header) {
    margin-bottom: 12px;
  }
  // 触摸目标 ≥44px
  :deep(.el-tabs__item) {
    min-height: 44px;
    font-size: 15px;
  }
}
.mobile-progress {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  .section-title {
    font-weight: 600;
  }
  .section-hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
// 移动端小屏（768px 以下）卡片本就单列；这里覆盖平板宽度，保证移动端始终单列
.progress-list {
  :deep(.el-col) {
    flex: 0 0 100%;
    max-width: 100%;
  }
}
.realtime-card {
  cursor: pointer;
  :deep(.el-card__body) {
    padding: 12px;
  }
  .realtime-body {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
  }
  .realtime-icon {
    flex-shrink: 0;
    color: var(--el-color-primary);
  }
  .realtime-text {
    flex: 1;
    min-width: 0;
  }
  .realtime-title {
    font-size: 14px;
    font-weight: 600;
  }
  .realtime-desc {
    margin-top: 2px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .realtime-arrow {
    flex-shrink: 0;
    color: var(--el-text-color-secondary);
  }
}
// 对话页签：单列铺满宽度，高度交给内容自适应，由页面滚动（移动端不固定视口高度）
.mobile-collab {
  width: 100%;
  // 会话列表 + 聊天窗口上下堆叠后给一个可视高度，内容不足时不留大片空白
  :deep(.collab-panel) {
    min-height: 480px;
  }
}
</style>
