<script lang="ts" setup>
import type { HookItem } from "@@/apis/cd/type"
import { getTreeApi, listHooksApi } from "@@/apis/cd"
import AiPanel from "./components/AiPanel.vue"
import DeployLogPanel from "./components/DeployLogPanel.vue"
import HookCard from "./components/HookCard.vue"
import HookDialog from "./components/HookDialog.vue"

/**
 * 项目详情页（CD 面板，隐藏页面）
 * - 路由 /projects/:id（constantRoutes 隐藏注册），从项目目录页点击项目进入
 * - 结构：项目头（返回 + 项目名）→ CD 钩子管理（卡片列表 + 创建/编辑/删除/检查/手动部署/重置 webhook/docker 安装）
 *   → AI 开发区（AiPanel：本项目进度 + 聊天室入口）→ 内嵌部署日志面板
 * - useRoute().params.id 取 projectId；非法或接口 404（项目不存在）时展示失败态
 * - 错误兜底按 dev-guide 第 10 节：拦截器统一弹错，页面 catch 只做状态处理；静默刷新失败保留旧数据
 * - 移动端（<992px，媒体查询）：头部与区块标题纵向、按钮全宽；钩子卡片单列堆叠；
 *   「AI 开发」区与「部署日志」面板纵向排布（AI 区在上）；桌面端保持原有顺序与布局
 */
const route = useRoute()
const router = useRouter()

// #region projectId 与加载态

/** 路由参数解析出的项目 ID（非法时展示失败态） */
const projectId = computed(() => {
  const id = Number(route.params.id)
  return Number.isInteger(id) && id > 0 ? id : NaN
})

const loading = ref(false)

const failed = ref(false)

/** 项目名（从目录树推导，仅用于头部与 AI 区展示；失败不影响页面） */
const projectName = ref("")

/** AI 区使用的项目 ID（非法 id 按「全部项目」处理，不按名称兜底匹配） */
const aiProjectId = computed(() => (Number.isNaN(projectId.value) ? undefined : projectId.value))

/** 钩子列表（listHooksApi 出参） */
const hooks = ref<HookItem[]>([])

/** 拉取钩子列表；silent 为 true 时静默刷新（失败保留旧数据，不进失败态） */
async function load(silent = false) {
  const id = projectId.value
  if (Number.isNaN(id)) {
    failed.value = true
    return
  }
  if (!silent) {
    loading.value = true
    failed.value = false
    hooks.value = []
  }
  try {
    hooks.value = await listHooksApi(id)
    failed.value = false
  } catch {
    // 拦截器已弹错（404 项目不存在等）；非静默加载进失败态，静默刷新保留旧数据
    if (!silent) {
      failed.value = true
      hooks.value = []
    }
  } finally {
    loading.value = false
  }
}

/** 拉取目录树推导项目名（仅展示用，失败静默降级为「项目 #id」） */
function loadProjectName() {
  const id = projectId.value
  if (Number.isNaN(id)) return
  projectName.value = ""
  getTreeApi()
    .then((res) => {
      projectName.value = res.projects.find(p => p.id === id)?.name || `项目 #${id}`
    })
    .catch(() => {
      projectName.value = `项目 #${id}`
    })
}

onMounted(() => {
  load()
  loadProjectName()
})

// 同一组件实例在不同项目 id 间跳转时重新加载
watch(() => route.params.id, (nv, ov) => {
  if (nv && nv !== ov && route.path.startsWith("/projects/")) {
    load()
    loadProjectName()
  }
})

// #endregion

// #region 返回项目目录

/** 返回：从目录页进入时回退历史；直接打开 URL 时回目录页 */
function goBack() {
  const back = (window.history.state as { back?: string } | null)?.back
  if (back) {
    router.back()
  } else {
    router.push("/projects")
  }
}

// #endregion

// #region 创建/编辑钩子弹窗

const dialogVisible = ref(false)

const dialogMode = ref<"create" | "edit">("create")

/** 编辑中的钩子（创建模式为 null） */
const dialogHook = ref<HookItem | null>(null)

/** 打开创建弹窗 */
function openCreate() {
  dialogMode.value = "create"
  dialogHook.value = null
  dialogVisible.value = true
}

/** 打开编辑弹窗 */
function openEdit(hook: HookItem) {
  dialogMode.value = "edit"
  dialogHook.value = hook
  dialogVisible.value = true
}

/** 弹窗提交成功：静默刷新列表取权威数据 */
function onDialogSuccess() {
  load(true)
}

/** 卡片内变更（删除/重置 webhook/检查完成）：静默刷新列表 */
function onHookChanged() {
  load(true)
}

// #endregion
</script>

<template>
  <div class="app-container">
    <el-card v-loading="loading" shadow="never" class="detail-card">
      <template #header>
        <div class="page-header">
          <div class="page-title">
            <span>项目详情</span>
            <el-tag v-if="projectName" size="small" class="name-tag">
              {{ projectName }}
            </el-tag>
          </div>
          <el-button size="small" class="back-btn" @click="goBack">
            返回项目目录
          </el-button>
        </div>
      </template>

      <!-- 失败态：projectId 非法或接口 404（项目不存在） -->
      <div v-if="failed" class="failed-block">
        <el-result icon="warning" title="项目不存在" sub-title="该项目可能已被删除或地址无效">
          <template #extra>
            <el-button type="primary" @click="goBack">
              返回项目目录
            </el-button>
          </template>
        </el-result>
      </div>

      <template v-else>
        <!-- CD 钩子管理 -->
        <div class="section-header">
          <span class="section-title">CD 钩子</span>
          <el-button size="small" type="primary" @click="openCreate">
            创建钩子
          </el-button>
        </div>
        <el-row v-if="hooks.length" :gutter="12">
          <el-col v-for="hook in hooks" :key="hook.id" :xs="24" :md="12" class="hook-col">
            <HookCard :hook="hook" @edit="openEdit(hook)" @changed="onHookChanged" />
          </el-col>
        </el-row>
        <el-empty v-else description="暂无钩子，请先创建 CD 钩子" />

        <!-- 移动端 AI 区与部署日志纵向排布（AI 区在上）；桌面端顺序与布局不变 -->
        <div class="dev-sections">
          <!-- AI 开发：本项目进度展示 + 聊天室入口（接口不可用时只影响本区） -->
          <AiPanel class="ai-section" :project-id="aiProjectId" :project-name="projectName" />

          <!-- 内嵌部署日志面板（#38 组件，执行进度在面板查看） -->
          <div class="log-section">
            <div class="section-header log-header">
              <span class="section-title">部署日志</span>
            </div>
            <DeployLogPanel :project-id="projectId" />
          </div>
        </div>
      </template>
    </el-card>

    <!-- 创建/编辑钩子弹窗 -->
    <HookDialog v-model="dialogVisible" :project-id="projectId" :mode="dialogMode" :hook="dialogHook" @success="onDialogSuccess" />
  </div>
</template>

<style lang="scss" scoped>
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.page-title {
  display: flex;
  align-items: center;
  font-weight: 600;
}
.name-tag {
  margin-left: 10px;
}
.failed-block {
  padding: 20px 0;
}
.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 4px 0 12px;
}
.section-title {
  font-size: 15px;
  font-weight: 600;
}
.ai-section,
.log-header {
  margin-top: 24px;
}

// 桌面端：AI 区与日志面板依次纵向占满整行（原有顺序与间距保持不变）
.dev-sections {
  display: block;
}

// 移动端（<992px）：抬头/区块标题纵向、按钮全宽、钩子卡片单列堆叠；
// AI 区 → 部署日志纵向排布，钩子卡片间补纵向间距
@media (max-width: 991px) {
  .detail-card :deep(.el-card__body) {
    padding: 14px;
  }
  .page-header {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .back-btn {
    width: 100%;
    min-height: 44px;
  }
  .failed-block :deep(.el-button) {
    width: 100%;
    min-height: 44px;
  }
  .section-header {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .section-header .el-button {
    width: 100%;
    min-height: 44px;
  }
  .hook-col {
    margin-bottom: 12px;
  }
  .hook-col:last-child {
    margin-bottom: 0;
  }
  .dev-sections {
    display: flex;
    flex-direction: column;
  }
  .ai-section,
  .log-header {
    margin-top: 20px;
  }
}
</style>
