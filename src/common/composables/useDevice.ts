import { DeviceEnum } from "@@/constants/app-key"
import { useAppStore } from "@/pinia/stores/app"

/**
 * 设备类型 Composable
 * - app store 延迟到调用时获取：组件/模块导入阶段不访问 Pinia，避免测试在未激活 Pinia 时导入组件直接报错
 * - 所有调用点都在组件 setup 或函数内执行，行为与原来一致
 */
export function useDevice() {
  const appStore = useAppStore()
  const isMobile = computed(() => appStore.device === DeviceEnum.Mobile)
  const isDesktop = computed(() => appStore.device === DeviceEnum.Desktop)
  return { isMobile, isDesktop }
}
