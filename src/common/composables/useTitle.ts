/** 项目标题（为空时不拼接，标签页只显示路由标题） */
const VITE_APP_TITLE = import.meta.env.VITE_APP_TITLE ?? ""

/** 动态标题 */
const dynamicTitle = ref<string>("")

/** 设置标题 */
function setTitle(title?: string) {
  dynamicTitle.value = title
    ? (VITE_APP_TITLE ? `${VITE_APP_TITLE} | ${title}` : title)
    : VITE_APP_TITLE
}

// 监听标题变化
watch(dynamicTitle, (value, oldValue) => {
  if (document && value !== oldValue) {
    document.title = value
  }
})

/** 标题 Composable */
export function useTitle() {
  return { setTitle }
}
