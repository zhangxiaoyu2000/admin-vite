<script lang="ts" setup>
import type * as Cd from "@@/apis/cd/type"
import type { FormInstance, FormItemRule, FormRules } from "element-plus"
import { createProjectApi, serverTestApi, updateProjectApi } from "@@/apis/cd"
import { useDevice } from "@@/composables/useDevice"

/**
 * 创建/编辑项目弹窗
 * - 挂载于项目目录页（#39），由目录页传入所在文件夹 ID 与编辑时的项目数据；本组件不建路由
 * - 七组字段：名称、类型、技术栈（key:value）、代码仓库（key:value）、是否私有、私有仓库密钥、部署目标服务器
 * - 编辑模式复用同弹窗：出参敏感字段本就脱敏（如 ******），密码/密钥一律不回显，提交空值=不修改
 * - 移动端（<992px）：弹窗全屏、标签置顶；键值对输入组纵向排列，密钥/测试连接等字段全宽、按钮可点区域 ≥44px
 * - 提交成功后 emit("success")，由目录页负责刷新树
 */

interface Props {
  /** 弹窗模式：create 新建（提交到 folderId 指向的文件夹）/ edit 编辑 */
  mode: "create" | "edit"
  /** 创建时项目所在的文件夹 ID（由目录页上下文决定，弹窗内不提供移动文件夹） */
  folderId: number
  /** 编辑时的项目数据（脱敏出参）：树条目或项目详情均可；创建模式忽略 */
  project?: Cd.ProjectItem | Cd.ProjectDetailData | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /** 提交成功（创建/编辑均触发），目录页据此刷新树 */
  success: []
}>()

/** 弹窗可见性（v-model） */
const visible = defineModel<boolean>({ required: true })

// 移动端判定：只影响展示形态，提交逻辑两端共用
const { isMobile } = useDevice()

const isEdit = computed(() => props.mode === "edit")

const title = computed(() => (isEdit.value ? "编辑项目" : "创建项目"))

// 键值对输入组的行结构（tech_stack 与 repo 共用），提交时再合成 Record
interface KvRow {
  key: string
  value: string
}

const formRef = ref<FormInstance>()

const submitting = ref(false)

const testing = ref(false)

// 测试连接的最近一次结果（200 + ok=false 也算失败），内联展示成功/失败与原因
const testResult = ref<Cd.ServerTestResponseData | null>(null)

const form = reactive({
  name: "",
  project_type: "mono" as "mono" | "distributed",
  tech_stack: [{ key: "", value: "" }] as KvRow[],
  repo: [{ key: "", value: "" }] as KvRow[],
  is_private: false,
  repo_secret: "",
  server: {
    ip: "",
    ssh_port: 22,
    username: "",
    password: "",
    sudo_password: ""
  }
})

// 编辑时密钥是否必填：原私有仓库留空=不修改；原公开仓库转私有则必须补密钥
const repoSecretRequired = computed(() => form.is_private && (!isEdit.value || !props.project?.is_private))

// IPv4（每段 0~255）或域名（字母/数字/连字符/下划线，按点分隔，允许单标签如 localhost）
const IPV4_RE = /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/
// 域名整体不能是纯数字+点的组合（如 999.1.1.1），否则该形态会被误当域名绕过 IPv4 的每段范围校验
const DOMAIN_RE = /^(?!\d+(\.\d+)*$)[\w-]+(\.[\w-]+)*$/

/** IP 校验：创建模式必填，编辑模式留空=不修改；填写时须为 IPv4 或域名 */
function validateIp(_rule: FormItemRule, value: string, callback: (error?: Error) => void) {
  const v = (value ?? "").trim()
  if (!v) {
    if (!isEdit.value) {
      return callback(new Error("请输入服务器 IP 或域名"))
    }
    return callback()
  }
  if (!IPV4_RE.test(v) && !DOMAIN_RE.test(v)) {
    return callback(new Error("仅支持 IPv4 或域名"))
  }
  callback()
}

/** SSH 端口校验：整数 1~65535 */
function validateSshPort(_rule: FormItemRule, value: number | null | undefined, callback: (error?: Error) => void) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 65535) {
    return callback(new Error("端口需为 1~65535 的整数"))
  }
  callback()
}

/** 账户校验：创建模式必填，编辑模式留空=不修改 */
function validateUsername(_rule: FormItemRule, value: string, callback: (error?: Error) => void) {
  if (!value.trim() && !isEdit.value) {
    return callback(new Error("请输入 SSH 账户"))
  }
  callback()
}

/** 密码校验：创建模式必填；编辑模式留空=不修改（出参脱敏，无法回显） */
function validatePassword(_rule: FormItemRule, value: string, callback: (error?: Error) => void) {
  if (!value && !isEdit.value) {
    return callback(new Error("请输入 SSH 密码"))
  }
  callback()
}

/** 私有仓库密钥校验：原公开仓库转私有必须补密钥，其余留空=不修改 */
function validateRepoSecret(_rule: FormItemRule, value: string, callback: (error?: Error) => void) {
  if (repoSecretRequired.value && !value) {
    return callback(new Error("私有仓库需填写密钥"))
  }
  callback()
}

const rules: FormRules = {
  "name": [
    { required: true, message: "请输入项目名称", trigger: "blur" },
    { min: 1, max: 64, message: "名称长度需在 1~64 个字符之间", trigger: "blur" }
  ],
  "project_type": [
    { required: true, message: "请选择项目类型", trigger: "change" }
  ],
  "repo_secret": [
    { validator: validateRepoSecret, trigger: "blur" }
  ],
  "server.ip": [
    { validator: validateIp, trigger: "blur" }
  ],
  "server.ssh_port": [
    { validator: validateSshPort, trigger: "change" }
  ],
  "server.username": [
    { validator: validateUsername, trigger: "blur" }
  ],
  "server.password": [
    { validator: validatePassword, trigger: "blur" }
  ]
}

function blankKv(): KvRow[] {
  return [{ key: "", value: "" }]
}

/** 脱敏出参里的 Record 还原成输入组行；空对象时保留一行占位 */
function toKvRows(record: Record<string, string> | undefined): KvRow[] {
  const rows = Object.entries(record ?? {}).map(([key, value]) => ({ key, value }))
  return rows.length ? rows : blankKv()
}

function addKv(list: KvRow[]) {
  list.push({ key: "", value: "" })
}

function removeKv(list: KvRow[], index: number) {
  list.splice(index, 1)
  // 删空后保留一行占位，便于继续输入
  if (!list.length) {
    list.push({ key: "", value: "" })
  }
}

/** 输入组行合成 Record；键值不完整、键重复或全为空时返回错误原因 */
function toKvRecord(list: KvRow[]): { record?: Record<string, string>, error?: string } {
  const record: Record<string, string> = {}
  for (const row of list) {
    const key = row.key.trim()
    const value = row.value.trim()
    if (!key && !value) {
      continue
    }
    if (!key || !value) {
      return { error: "键和值都需填写" }
    }
    if (record[key] !== undefined) {
      return { error: `键「${key}」重复` }
    }
    record[key] = value
  }
  if (!Object.keys(record).length) {
    return { error: "请至少填写一条键值对" }
  }
  return { record }
}

// 弹窗打开时按模式初始化表单（编辑回显脱敏出参，创建清空），并清理上一次校验残留
watch(visible, (open) => {
  if (!open) {
    return
  }
  testResult.value = null
  if (isEdit.value && props.project) {
    form.name = props.project.name
    form.project_type = props.project.project_type
    form.tech_stack = toKvRows(props.project.tech_stack)
    form.repo = toKvRows(props.project.repo)
    form.is_private = props.project.is_private
    form.repo_secret = ""
    // 脱敏出参含 server 时可回显 IP/端口/账户（非敏感字段）；树条目无 server 时留空由用户补填，留空=不修改
    if ("server" in props.project && props.project.server) {
      form.server.ip = props.project.server.ip
      form.server.ssh_port = props.project.server.ssh_port
      form.server.username = props.project.server.username
    } else {
      form.server.ip = ""
      form.server.ssh_port = 22
      form.server.username = ""
    }
    form.server.password = ""
    form.server.sudo_password = ""
  } else {
    form.name = ""
    form.project_type = "mono"
    form.tech_stack = blankKv()
    form.repo = blankKv()
    form.is_private = false
    form.repo_secret = ""
    form.server.ip = ""
    form.server.ssh_port = 22
    form.server.username = ""
    form.server.password = ""
    form.server.sudo_password = ""
  }
  nextTick(() => formRef.value?.clearValidate())
})

/** 测试连接：按当前填写的服务器信息调 serverTestApi；密码留空时无法测试 */
async function handleTest() {
  const ip = form.server.ip.trim()
  const username = form.server.username.trim()
  if (!ip || !username || !form.server.password) {
    ElMessage.warning("测试连接需先填写 IP、账户与密码")
    return
  }
  testing.value = true
  testResult.value = null
  try {
    const res = await serverTestApi({
      ip,
      ssh_port: form.server.ssh_port,
      username,
      password: form.server.password,
      sudo_password: form.server.sudo_password || undefined
    })
    // 业务失败也返回 200 + ok=false，一律按结果展示原因
    testResult.value = res
    if (res.ok) {
      ElMessage.success(res.message || "连接成功")
    } else {
      ElMessage.error(res.message || "连接失败")
    }
  } catch {
    // HTTP 错误已由拦截器统一弹错；此处仅记录内联展示状态
    testResult.value = { ok: false, message: "连接失败，请稍后重试" }
  } finally {
    testing.value = false
  }
}

async function handleSubmit() {
  if (isEdit.value && !props.project) {
    ElMessage.error("缺少项目数据，无法编辑")
    return
  }
  if (!isEdit.value && !props.folderId) {
    ElMessage.warning("缺少所在文件夹，请从目录树中选择位置后创建")
    return
  }
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const techStack = toKvRecord(form.tech_stack)
  if (techStack.error) {
    ElMessage.warning(`技术栈：${techStack.error}`)
    return
  }
  const repo = toKvRecord(form.repo)
  if (repo.error) {
    ElMessage.warning(`代码仓库：${repo.error}`)
    return
  }

  // server 入参：IP 与账户齐全才提交；密码/sudo 留空不提交（编辑模式=不修改，契约约定）
  const ip = form.server.ip.trim()
  const username = form.server.username.trim()
  const hasServerBase = ip !== "" && username !== ""
  const hasSecretInput = form.server.password !== "" || form.server.sudo_password !== ""
  // 编辑模式只改密码而未填 IP/账户时，server 无法提交，密码变更会被静默忽略——此处显式拦截
  if (isEdit.value && hasSecretInput && !hasServerBase) {
    ElMessage.warning("修改服务器密码需同时填写 IP 与账户")
    return
  }
  const server: Cd.ProjectServerInput | undefined = hasServerBase
    ? {
        ip,
        ssh_port: form.server.ssh_port,
        username,
        password: form.server.password,
        ...(form.server.sudo_password ? { sudo_password: form.server.sudo_password } : {})
      }
    : undefined

  const base = {
    name: form.name.trim(),
    project_type: form.project_type,
    tech_stack: techStack.record as Record<string, string>,
    repo: repo.record as Record<string, string>,
    is_private: form.is_private,
    ...(form.repo_secret ? { repo_secret: form.repo_secret } : {})
  }

  submitting.value = true
  try {
    if (isEdit.value && props.project) {
      await updateProjectApi(props.project.id, {
        ...base,
        ...(server ? { server } : {})
      })
      ElMessage.success("编辑项目成功")
    } else {
      // 创建模式规则已保证 IP/账户必填，server 必然存在
      if (!server) {
        ElMessage.warning("请填写服务器 IP 与账户")
        return
      }
      await createProjectApi({
        ...base,
        folder_id: props.folderId,
        server
      })
      ElMessage.success("创建项目成功")
    }
    visible.value = false
    emit("success")
  } catch {
    // 拦截器已自动弹错；保留弹窗与已填内容，由用户修正后重试
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    :width="isMobile ? '100%' : '640px'"
    :fullscreen="isMobile"
    :close-on-click-modal="false"
    class="project-dialog"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      :label-width="isMobile ? undefined : '110px'"
      :label-position="isMobile ? 'top' : 'right'"
    >
      <el-form-item label="项目名称" prop="name">
        <el-input v-model="form.name" :maxlength="64" placeholder="1~64 个字符，同文件夹内唯一" />
      </el-form-item>
      <el-form-item label="项目类型" prop="project_type">
        <el-radio-group v-model="form.project_type">
          <el-radio value="mono">
            单体
          </el-radio>
          <el-radio value="distributed">
            分布式
          </el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="技术栈">
        <div class="kv-group">
          <div v-for="(row, index) in form.tech_stack" :key="index" class="kv-row">
            <el-input v-model="row.key" class="kv-input" placeholder="键，如 backend" />
            <el-input v-model="row.value" class="kv-input" placeholder="值，如 FastAPI" />
            <el-button link type="danger" @click="removeKv(form.tech_stack, index)">
              删除
            </el-button>
          </div>
          <el-button size="small" @click="addKv(form.tech_stack)">
            添加一项
          </el-button>
        </div>
      </el-form-item>
      <el-form-item label="代码仓库">
        <div class="kv-group">
          <div v-for="(row, index) in form.repo" :key="index" class="kv-row">
            <el-input v-model="row.key" class="kv-input" placeholder="键，如 origin" />
            <el-input v-model="row.value" class="kv-input" placeholder="值，如 github.com/owner/repo" />
            <el-button link type="danger" @click="removeKv(form.repo, index)">
              删除
            </el-button>
          </div>
          <el-button size="small" @click="addKv(form.repo)">
            添加一项
          </el-button>
        </div>
      </el-form-item>
      <el-form-item label="私有仓库">
        <el-switch v-model="form.is_private" />
      </el-form-item>
      <el-form-item v-if="form.is_private" label="仓库密钥" prop="repo_secret">
        <el-input
          v-model="form.repo_secret"
          type="password"
          show-password
          :placeholder="isEdit && props.project?.is_private ? '留空=不修改' : '私有仓库必填'"
        />
      </el-form-item>
      <el-divider content-position="left">
        部署目标服务器
      </el-divider>
      <el-form-item label="IP / 域名" prop="server.ip">
        <el-input v-model="form.server.ip" placeholder="公网 IPv4，或与平台同局域网的 IP / 域名" />
      </el-form-item>
      <el-form-item label="SSH 端口" prop="server.ssh_port">
        <el-input-number v-model="form.server.ssh_port" :min="1" :max="65535" step-strictly />
      </el-form-item>
      <el-form-item label="账户" prop="server.username">
        <el-input v-model="form.server.username" placeholder="SSH 登录账户" />
      </el-form-item>
      <el-form-item label="密码" prop="server.password">
        <el-input
          v-model="form.server.password"
          type="password"
          show-password
          :placeholder="isEdit ? '留空=不修改' : 'SSH 登录密码'"
        />
      </el-form-item>
      <el-form-item label="sudo 密码">
        <el-input
          v-model="form.server.sudo_password"
          type="password"
          show-password
          :placeholder="isEdit ? '选填，留空=不修改' : '选填，需要提权时使用'"
        />
      </el-form-item>
      <el-form-item label="测试连接">
        <div class="test-area">
          <el-button :loading="testing" @click="handleTest">
            测试连接
          </el-button>
          <el-alert
            v-if="testResult"
            class="test-result"
            :type="testResult.ok ? 'success' : 'error'"
            :title="testResult.message"
            :closable="false"
          />
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="dialog-footer">
        <el-button @click="visible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">
          确定
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style lang="scss" scoped>
.kv-group {
  width: 100%;
}
.kv-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.kv-input {
  flex: 1;
}
.test-area {
  width: 100%;
}
.test-result {
  margin-top: 8px;
}
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  .el-button {
    margin-left: 0;
  }
}

// 全屏弹窗（移动端）：头部与底部固定，仅表单主体滚动，提交按钮始终可见
:global(.project-dialog.is-fullscreen) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:global(.project-dialog.is-fullscreen .el-dialog__header),
:global(.project-dialog.is-fullscreen .el-dialog__footer) {
  flex-shrink: 0;
}
:global(.project-dialog.is-fullscreen .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

// 移动端（<992px）：键值对纵向排列，密钥/测试连接全宽，按钮触摸目标 ≥44px
@media (max-width: 991px) {
  .kv-row {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding: 10px 0;
    border-bottom: 1px dashed var(--el-border-color-lighter);
  }
  .kv-input {
    width: 100%;
    flex: none;
  }
  .kv-row .el-button {
    align-self: flex-end;
    min-height: 40px;
  }
  .kv-group > .el-button {
    width: 100%;
    min-height: 44px;
  }
  .el-input-number {
    width: 100%;
  }
  .test-area .el-button {
    width: 100%;
    min-height: 44px;
  }
  .test-result {
    width: 100%;
  }
  .dialog-footer .el-button {
    flex: 1;
    min-height: 44px;
  }
}
</style>
