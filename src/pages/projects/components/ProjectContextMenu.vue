<script lang="ts" setup>
/**
 * 项目目录页右键菜单（自定义浮层）
 * - 由目录页统一控制：传入可见性、鼠标坐标与按目标生成的菜单项，点击项后 emit("select", command)
 * - 点击空白、滚动、路由切换的关闭逻辑在目录页处理，本组件只负责展示与派发命令
 * - 使用 fixed 定位跟随鼠标，z-index 高于页面内容但低于 Element 的确认框
 */
interface MenuOption {
  /** 动作标识，由目录页按右键目标分派 */
  command: string
  /** 菜单文案 */
  label: string
  /** 危险操作（删除）用红色展示 */
  danger?: boolean
  /** 与前一项之间加分隔线（分组） */
  divided?: boolean
}

const props = defineProps<{
  /** 是否展示菜单 */
  visible: boolean
  /** 视口坐标 X（clientX） */
  x: number
  /** 视口坐标 Y（clientY） */
  y: number
  /** 当前右键目标的可用动作 */
  options: MenuOption[]
}>()

const emit = defineEmits<{
  /** 点击某个菜单项 */
  select: [command: string]
}>()
</script>

<template>
  <ul
    v-show="props.visible"
    class="project-context-menu"
    :style="{ left: `${props.x}px`, top: `${props.y}px` }"
    @contextmenu.prevent.stop
  >
    <li
      v-for="option in props.options"
      :key="option.command"
      :class="{ danger: option.danger, divided: option.divided }"
      @click="emit('select', option.command)"
    >
      {{ option.label }}
    </li>
  </ul>
</template>

<style lang="scss" scoped>
.project-context-menu {
  position: fixed;
  z-index: 3000;
  min-width: 150px;
  margin: 0;
  padding: 4px 0;
  list-style: none;
  font-size: 13px;
  color: var(--el-text-color-regular);
  background-color: var(--el-bg-color-overlay);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  box-shadow: var(--el-box-shadow-light);
  li {
    padding: 7px 14px;
    cursor: pointer;
    white-space: nowrap;
    &:hover {
      color: var(--el-color-primary);
      background-color: var(--el-fill-color-light);
    }
    &.danger {
      color: var(--el-color-danger);
    }
    &.divided {
      margin-top: 4px;
      border-top: 1px solid var(--el-border-color-lighter);
      padding-top: 7px;
    }
  }
}
</style>
