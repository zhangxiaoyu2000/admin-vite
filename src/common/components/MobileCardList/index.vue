<script lang="ts" setup>
import type {
  MobileCardField,
  MobileCardItem,
  MobileCardListProps,
  MobileCardStatus,
  MobileCardTagType
} from "./type"
import { ArrowDown, WarningFilled } from "@element-plus/icons-vue"

/**
 * 移动端卡片列表（MobileCardList）
 * - 用途：表格类页面在手机端转为单列卡片；桌面端仍用表格，由调用方按 isMobile 决定是否渲染本组件
 * - 入口：用户 / 角色 / 权限 / 执行记录等列表页；传入 items 与字段配置即可，行数据结构由调用方决定
 * - 能力：主信息、次信息（多行）、状态徽标、额外字段、操作区；空态 / 加载态 / 失败重试 / 简化分页
 * - 操作收纳：≤ maxVisibleActions 个按钮直出，其余收进「更多」下拉
 * - 差异：组件自身不判断设备，样式以移动端优先（单列、触摸目标 ≥44px）
 */

const props = withDefaults(defineProps<MobileCardListProps>(), {
  loading: false,
  failed: false,
  total: 0,
  page: 1,
  pageSize: 10,
  titleKey: "",
  subtitleKeys: () => [],
  statusKey: "",
  statusMap: () => ({}),
  fields: () => [],
  actions: () => [],
  maxVisibleActions: 2,
  itemKey: "id",
  emptyText: "暂无数据",
  loadingRows: 3
})

// 事件名遵循 vue/custom-event-name-casing（camelCase）；父组件仍以 @page-change 监听
const emit = defineEmits<{
  pageChange: [page: number]
  retry: []
  action: [key: string, item: MobileCardItem]
}>()

// #region 取值与格式化
/** 空值统一兜底为「-」，避免配置缺失时出现空白 */
function toText(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "-"
  }
  return String(value)
}

function readByKey(item: MobileCardItem, key?: string): unknown {
  if (!key) {
    return undefined
  }
  return item[key]
}

/** 主信息：优先 titleGetter（可做多字段兜底），否则按 titleKey 取值 */
function displayTitle(item: MobileCardItem): string {
  try {
    if (props.titleGetter) {
      return toText(props.titleGetter(item))
    }
    return toText(readByKey(item, props.titleKey))
  } catch {
    return "-"
  }
}

/** 次信息：按 subtitleKeys 顺序逐行展示，空值行跳过 */
function subtitleLines(item: MobileCardItem): string[] {
  return props.subtitleKeys
    .map(key => toText(readByKey(item, key)))
    .filter(text => text !== "-")
}

/** 额外字段值：formatter > getter > key，取值异常时兜底为「-」 */
function fieldText(field: MobileCardField, item: MobileCardItem): string {
  try {
    if (field.formatter) {
      return toText(field.formatter(item))
    }
    if (field.getter) {
      return toText(field.getter(item))
    }
    return toText(readByKey(item, field.key))
  } catch {
    return "-"
  }
}

/** 状态徽标：配置缺失 / 无值时返回 null，命中映射取文案与配色，未命中回显原始值 */
function statusOf(item: MobileCardItem): MobileCardStatus | null {
  if (!props.statusKey) {
    return null
  }
  const raw = readByKey(item, props.statusKey)
  if (raw === null || raw === undefined || raw === "") {
    return null
  }
  const mapped = props.statusMap[String(raw)]
  if (mapped === undefined) {
    return { text: String(raw), type: "info" }
  }
  if (typeof mapped === "string") {
    return { text: mapped, type: "info" }
  }
  return { text: mapped.text, type: mapped.type ?? "info" }
}

function statusText(item: MobileCardItem): string {
  return statusOf(item)?.text ?? ""
}

function statusType(item: MobileCardItem): MobileCardTagType {
  return statusOf(item)?.type ?? "info"
}

/** 行 key：取 itemKey 对应值，缺失时退回索引 */
function itemKeyValue(item: MobileCardItem, index: number): string | number {
  const key = props.itemKey ? item[props.itemKey] : undefined
  if (typeof key === "string" || typeof key === "number") {
    return key
  }
  return index
}
// #endregion

// #region 操作区
/** 直出的操作按钮 */
const visibleActions = computed(() => props.actions.slice(0, Math.max(0, props.maxVisibleActions)))

/** 收进「更多」下拉的操作按钮 */
const overflowActions = computed(() => props.actions.slice(Math.max(0, props.maxVisibleActions)))

function handleAction(key: string, item: MobileCardItem) {
  emit("action", key, item)
}
// #endregion

// #region 分页
const totalPages = computed(() => {
  const size = props.pageSize > 0 ? props.pageSize : 10
  return Math.max(1, Math.ceil(props.total / size))
})

/** 展示用当前页：props.page 越界时收敛到合法范围 */
const currentPage = computed(() => Math.min(Math.max(1, props.page), totalPages.value))

function goPage(target: number) {
  const next = Math.min(Math.max(1, target), totalPages.value)
  if (next !== props.page) {
    emit("pageChange", next)
  }
}
// #endregion
</script>

<template>
  <div class="mcl">
    <!-- 加载态：骨架卡片 -->
    <template v-if="loading">
      <div v-for="n in loadingRows" :key="n" class="mcl-card mcl-card--skeleton">
        <el-skeleton :rows="3" animated />
      </div>
    </template>

    <!-- 失败态：非静默失败进入，提供重试入口 -->
    <div v-else-if="failed" class="mcl-state">
      <el-icon :size="40" class="mcl-state-icon">
        <WarningFilled />
      </el-icon>
      <p class="mcl-state-text">
        加载失败，请稍后重试
      </p>
      <el-button type="primary" plain class="mcl-state-btn" @click="emit('retry')">
        重试
      </el-button>
    </div>

    <!-- 空态 -->
    <el-empty v-else-if="!items.length" :image-size="90" :description="emptyText" />

    <!-- 卡片列表：内容区可由 item 插槽整体替换，操作区可由 actions 插槽替换 -->
    <template v-else>
      <div
        v-for="(item, index) in items"
        :key="itemKeyValue(item, index)"
        class="mcl-card"
      >
        <slot name="item" :item="item" :index="index">
          <div class="mcl-head">
            <div class="mcl-title">
              {{ displayTitle(item) }}
            </div>
            <el-tag v-if="statusText(item)" :type="statusType(item)" size="small" class="mcl-status">
              {{ statusText(item) }}
            </el-tag>
          </div>
          <div v-if="subtitleLines(item).length" class="mcl-sub">
            <div v-for="(line, lineIndex) in subtitleLines(item)" :key="lineIndex">
              {{ line }}
            </div>
          </div>
          <div v-if="fields.length" class="mcl-fields">
            <div v-for="field in fields" :key="field.key || field.label" class="mcl-field">
              <span class="mcl-field-label">{{ field.label }}</span>
              <span class="mcl-field-value">{{ fieldText(field, item) }}</span>
            </div>
          </div>
        </slot>

        <div v-if="actions.length || $slots.actions" class="mcl-actions">
          <slot name="actions" :item="item" :index="index">
            <el-button
              v-for="action in visibleActions"
              :key="action.key"
              class="mcl-action-btn"
              :type="action.danger ? 'danger' : undefined"
              plain
              :disabled="action.disabled"
              @click="handleAction(action.key, item)"
            >
              {{ action.label }}
            </el-button>
            <el-dropdown
              v-if="overflowActions.length"
              trigger="click"
              class="mcl-more"
            >
              <el-button class="mcl-action-btn" plain>
                更多
                <el-icon class="mcl-more-icon">
                  <ArrowDown />
                </el-icon>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-for="action in overflowActions"
                    :key="action.key"
                    :disabled="action.disabled"
                    :style="action.danger ? 'color: var(--el-color-danger)' : undefined"
                    @click="handleAction(action.key, item)"
                  >
                    {{ action.label }}
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </slot>
        </div>
      </div>

      <!-- 简化分页：上一页 / 当前页 / 下一页 + 总数 -->
      <div v-if="total > 0" class="mcl-pager">
        <el-button
          class="mcl-pager-btn"
          :disabled="currentPage <= 1"
          @click="goPage(currentPage - 1)"
        >
          上一页
        </el-button>
        <span class="mcl-pager-current">{{ currentPage }} / {{ totalPages }}</span>
        <el-button
          class="mcl-pager-btn"
          :disabled="currentPage >= totalPages"
          @click="goPage(currentPage + 1)"
        >
          下一页
        </el-button>
        <span class="mcl-pager-total">共 {{ total }} 条</span>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.mcl {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
}
.mcl-card {
  padding: 14px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  box-shadow: 0 1px 2px rgb(0 0 0 / 4%);
}
.mcl-card--skeleton {
  padding: 16px 14px;
}
.mcl-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.mcl-title {
  flex: 1;
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--el-text-color-primary);
  word-break: break-all;
}
.mcl-status {
  flex-shrink: 0;
}
.mcl-sub {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
  word-break: break-all;
}
.mcl-fields {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--el-border-color-lighter);
}
.mcl-field {
  display: flex;
  gap: 12px;
  font-size: 13px;
  line-height: 1.5;
}
.mcl-field-label {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}
.mcl-field-value {
  flex: 1;
  min-width: 0;
  text-align: right;
  color: var(--el-text-color-regular);
  word-break: break-all;
}
.mcl-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
}
/* 触摸目标 ≥44px，按钮均分操作区 */
.mcl-action-btn {
  flex: 1 1 0;
  min-width: 0;
  min-height: 44px;
  margin: 0;
}
.mcl-more {
  display: block;
  flex: 1 1 0;
  min-width: 0;

  .mcl-action-btn {
    width: 100%;
  }
}
.mcl-more-icon {
  margin-left: 2px;
}
.mcl-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 48px 16px;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  text-align: center;
}
.mcl-state-icon {
  color: var(--el-color-danger);
}
.mcl-state-text {
  margin: 0;
}
.mcl-state-btn {
  min-height: 44px;
  padding-right: 24px;
  padding-left: 24px;
}
.mcl-pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding-bottom: env(safe-area-inset-bottom);
}
.mcl-pager-btn {
  min-height: 44px;
  margin: 0;
}
.mcl-pager-current {
  font-size: 14px;
  color: var(--el-text-color-regular);
}
.mcl-pager-total {
  margin-left: auto;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
</style>
