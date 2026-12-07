/** 项目与 CD 部署（/v1/cd/*）接口类型定义 */

/** 部署执行状态（last_deploy_status 可为 null=从未部署） */
export type DeployStatus = "queued" | "running" | "success" | "failed"

/** 项目有效状态（由后端按盒子状态派生，见三套分工 5.1.1） */
export type ProjectStatus = "provisioning" | "running" | "paused" | "offline" | "destroying" | "destroyed" | "failed"

/** 项目可见性（5.1.2 新增，区别于 is_private 仓库私有） */
export type ProjectVisibility = "private" | "team" | "public"

/** AI Box 资源规格（5.1.2，单位：MiB / 核 / GiB） */
export interface ProjectResourceSpec {
  /** 内存（MiB） */
  memory_mb?: number
  /** CPU 核数 */
  cpu_cores?: number
  /** 磁盘（GiB） */
  disk_gb?: number
}

/** 执行触发来源 */
export type ExecutionTrigger = "webhook" | "manual" | "docker-install"

/** 执行日志级别（SSH stderr 记为 error） */
export type ExecutionLogLevel = "info" | "error"

/** 项目树中的文件夹节点（children 递归嵌套） */
export interface FolderNode {
  /** 文件夹 ID */
  id: number
  /** 文件夹名称 */
  name: string
  /** 父文件夹 ID（null=根级） */
  parent_id: number | null
  /** 子文件夹（树形递归） */
  children: FolderNode[]
}

/** 文件夹（POST/PUT 出参，扁平结构） */
export interface FolderItem {
  /** 文件夹 ID */
  id: number
  /** 文件夹名称 */
  name: string
  /** 父文件夹 ID（null=根级） */
  parent_id: number | null
}

/** 项目归属的部署概要信息 */
export interface ProjectSummary {
  /** 项目下钩子数量 */
  hooks_count: number
  /** 最近一次部署状态（null=从未部署） */
  last_deploy_status: DeployStatus | null
  /** 最近一次部署时间（null=从未部署） */
  last_deploy_at: string | null
}

/** 目录树中的项目条目 */
export interface ProjectItem {
  /** 项目 ID */
  id: number
  /** 归属文件夹 ID */
  folder_id: number
  /** 项目名称 */
  name: string
  /** 项目类型：mono 单体 / distributed 分布式 */
  project_type: "mono" | "distributed"
  /** 技术栈（key:value，如 { "backend": "FastAPI" }） */
  tech_stack: Record<string, string>
  /** 仓库地址（key:value，如 { "origin": "github.com/owner/repo" }） */
  repo: Record<string, string>
  /** 是否私有仓库 */
  is_private: boolean
  /** 部署概要（钩子数与最近部署状态） */
  summary: ProjectSummary
  /** 派生后的项目有效状态（旧后端不返回时前端按未知处理） */
  status?: ProjectStatus
  /** AI Box 状态（旧后端不返回） */
  box_status?: string
  /** 承载主机 ID（自动调度结果） */
  host_id?: string
  /** 承载主机名（仅展示） */
  host_name?: string
  /** 项目可见性 */
  visibility?: ProjectVisibility
}

/** GET /v1/cd/tree 出参（根树：文件夹树形嵌套 + 各文件夹下项目） */
export interface GetTreeResponseData {
  /** 文件夹树（根级数组，children 递归） */
  folders: FolderNode[]
  /** 项目列表（按 folder_id 归属） */
  projects: ProjectItem[]
}

/** POST /v1/cd/folders 入参 */
export interface CreateFolderRequestData {
  /** 文件夹名称（必填） */
  name: string
  /** 父文件夹 ID（null=创建到根级） */
  parent_id: number | null
}

/** PUT /v1/cd/folders/{folder_id} 入参（均可选，提交才改） */
export interface UpdateFolderRequestData {
  /** 文件夹名称 */
  name?: string
  /** 父文件夹 ID（移动时提交） */
  parent_id?: number | null
}

/** 通用删除出参（服务端保证 deleted=true，失败走 HTTP 错误） */
export interface DeleteResponseData {
  /** 是否删除成功 */
  deleted: boolean
}

/** 目标服务器信息（项目创建/编辑入参） */
export interface ProjectServerInput {
  /** 服务器 IP（支持 IPv4/域名） */
  ip: string
  /** SSH 端口（1~65535，默认 22） */
  ssh_port: number
  /** SSH 用户名 */
  username: string
  /** SSH 密码（平台加密存储，出参脱敏） */
  password: string
  /** sudo 密码（可选，需要提权时使用） */
  sudo_password?: string
}

/** 目标服务器（出参，敏感字段脱敏） */
export interface ProjectServerItem {
  /** 服务器配置 ID */
  id: number
  /** 服务器 IP */
  ip: string
  /** SSH 端口 */
  ssh_port: number
  /** SSH 用户名 */
  username: string
}

/** POST /v1/cd/projects 入参 */
export interface CreateProjectRequestData {
  /** 项目名称（1~64 字符，同父文件夹内唯一） */
  name: string
  /** 归属文件夹 ID */
  folder_id: number
  /** 项目类型：mono 单体 / distributed 分布式 */
  project_type: "mono" | "distributed"
  /** 技术栈（key:value） */
  tech_stack: Record<string, string>
  /** 仓库地址（key:value） */
  repo: Record<string, string>
  /** 是否私有仓库 */
  is_private: boolean
  /** 私有仓库密钥（is_private=true 时必填，平台加密存储，永不回显） */
  repo_secret?: string
  /** 目标服务器连接信息（可选：不填则由平台自动调度 AI Box，5.1.2） */
  server?: ProjectServerInput | null
  /** 项目可见性（私有/团队/公开） */
  visibility?: ProjectVisibility
  /** 指定调度主机 ID（null=自动调度） */
  host_id?: string | null
  /** AI Box 资源规格（省略使用默认 4096 MiB / 2 核 / 10 GiB） */
  resource?: ProjectResourceSpec
}

/** PUT /v1/cd/projects/{project_id} 入参（全部可选；敏感字段空值/缺失=不修改） */
export interface UpdateProjectRequestData {
  /** 项目名称 */
  name?: string
  /** 归属文件夹 ID（移动时提交） */
  folder_id?: number
  /** 项目类型 */
  project_type?: "mono" | "distributed"
  /** 技术栈（key:value） */
  tech_stack?: Record<string, string>
  /** 仓库地址（key:value） */
  repo?: Record<string, string>
  /** 是否私有仓库 */
  is_private?: boolean
  /** 私有仓库密钥（空值/缺失=不修改） */
  repo_secret?: string
  /** 目标服务器连接信息（password/sudo_password 空值=不修改） */
  server?: ProjectServerInput
  /** 项目可见性 */
  visibility?: ProjectVisibility
  /** 调度主机 ID（null=自动调度） */
  host_id?: string | null
  /** AI Box 资源规格 */
  resource?: ProjectResourceSpec
}

/** 项目创建/编辑出参（与树中条目相比多 server 明细，敏感字段脱敏） */
export interface ProjectDetailData {
  /** 项目 ID */
  id: number
  /** 项目名称 */
  name: string
  /** 归属文件夹 ID */
  folder_id: number
  /** 项目类型：mono 单体 / distributed 分布式 */
  project_type: "mono" | "distributed"
  /** 技术栈（key:value） */
  tech_stack: Record<string, string>
  /** 仓库地址（key:value） */
  repo: Record<string, string>
  /** 是否私有仓库 */
  is_private: boolean
  /** 项目可见性 */
  visibility?: ProjectVisibility
  /** 承载主机 ID（自动调度结果） */
  host_id?: string
  /** AI Box ID */
  box_id?: string
  /** AI Box 状态 */
  box_status?: string
  /** 派生后的项目有效状态 */
  status?: ProjectStatus
  /** 目标服务器（脱敏后；未配置 CD 部署时为 null） */
  server?: ProjectServerItem | null
}

/** POST /v1/cd/server/test 入参 */
export interface ServerTestRequestData {
  /** 服务器 IP（支持 IPv4/域名） */
  ip: string
  /** SSH 端口（默认 22） */
  ssh_port: number
  /** SSH 用户名 */
  username: string
  /** SSH 密码 */
  password: string
  /** sudo 密码（可选，非空时一并验证 sudo 可用性） */
  sudo_password?: string
}

/** POST /v1/cd/server/test 出参（业务失败也返回 200，看 ok） */
export interface ServerTestResponseData {
  /** 连接是否成功 */
  ok: boolean
  /** 结果说明（如「连接成功」「认证失败」） */
  message: string
}

/** 钩子最近一次环境检查结果 */
export interface HookLastCheck {
  /** 镜像仓库是否连通 */
  registry_ok: boolean
  /** 检查结果说明 */
  registry_message: string
  /** 目标服务器是否已安装 docker */
  docker_installed: boolean
  /** 检查时间 */
  checked_at: string
}

/** CD 钩子（部署单元）条目 */
export interface HookItem {
  /** 钩子 ID */
  id: number
  /** 服务标识（项目内唯一，如 frontend/backend） */
  name: string
  /** 目标服务器上的容器名 */
  container_name: string
  /** 镜像仓库地址 */
  registry: string
  /** 默认拉取版本（webhook/手动部署可用入参覆盖） */
  tag: string
  /** 扩展配置（YAML 字符串，仅 ports/env/health_check/restart） */
  config_extra: string | null
  /** webhook 回调地址（含 URL token，供 CI 调用） */
  webhook_url: string
  /** 创建时间 */
  created_at: string
  /** 最近一次环境检查结果（null=尚未检查） */
  last_check: HookLastCheck | null
}

/** GET /v1/cd/projects/{project_id}/hooks 出参 */
export type ListHooksResponseData = HookItem[]

/** POST /v1/cd/projects/{project_id}/hooks 入参 */
export interface CreateHookRequestData {
  /** 服务标识（项目内唯一，如 frontend/backend） */
  name: string
  /** 容器名（同一目标服务器维度全局唯一） */
  container_name: string
  /** 镜像仓库地址 */
  registry: string
  /** 默认拉取版本 */
  tag: string
  /** 扩展配置（YAML 字符串，可选） */
  config_extra?: string
}

/** PUT /v1/cd/hooks/{hook_id} 入参（同 POST，全部可选） */
export interface UpdateHookRequestData {
  /** 服务标识 */
  name?: string
  /** 容器名 */
  container_name?: string
  /** 镜像仓库地址 */
  registry?: string
  /** 默认拉取版本 */
  tag?: string
  /** 扩展配置（YAML 字符串） */
  config_extra?: string
}

/** POST /v1/cd/hooks/{hook_id}/webhook-reset 出参（旧 token 失效） */
export interface WebhookResetResponseData {
  /** 新生成的 webhook 回调地址 */
  webhook_url: string
}

/** POST /v1/cd/hooks/{hook_id}/check 出参（同时更新钩子 last_check） */
export interface HookCheckResponseData {
  /** 镜像仓库是否连通 */
  registry_ok: boolean
  /** 检查结果说明 */
  registry_message: string
  /** 目标服务器是否已安装 docker */
  docker_installed: boolean
}

/** 部署受理出参（webhook 与手动部署同构，受理即入队，status=queued） */
export interface DeployAcceptedResponseData {
  /** 是否受理成功 */
  accepted: boolean
  /** 生成的执行记录 ID */
  execution_id: number
  /** 服务标识 */
  hook: string
  /** 项目名称 */
  project: string
}

/** POST /v1/cd/hooks/{hook_id}/docker-install 出参（异步执行） */
export interface DockerInstallResponseData {
  /** 是否受理成功 */
  accepted: boolean
  /** 生成的执行记录 ID */
  execution_id: number
}

/** GET /v1/cd/projects/{project_id}/executions 入参（query 传参） */
export interface ListExecutionsRequestData {
  /** 按钩子筛选 */
  hook_id?: number
  /** 按状态筛选 */
  status?: DeployStatus
  /** 单页条数（默认 20） */
  limit?: number
  /** 偏移量（默认 0） */
  offset?: number
}

/** 执行记录列表条目 */
export interface ExecutionItem {
  /** 执行记录 ID */
  id: number
  /** 所属钩子 ID */
  hook_id: number
  /** 钩子服务标识 */
  hook_name: string
  /** 执行状态 */
  status: DeployStatus
  /** 触发来源 */
  trigger: ExecutionTrigger
  /** 触发方 IP（webhook 调用方） */
  source_ip: string | null
  /** 本次部署镜像（registry + tag 合成） */
  image: string
  /** 本次部署版本 */
  tag: string
  /** 开始时间（未开始为 null） */
  started_at: string | null
  /** 结束时间（未结束为 null） */
  finished_at: string | null
}

/** GET /v1/cd/projects/{project_id}/executions 出参（limit/offset 分页） */
export interface ListExecutionsResponseData {
  /** 符合条件的总条数 */
  total: number
  /** 当前页执行记录 */
  items: ExecutionItem[]
}

/** GET /v1/cd/executions/{execution_id} 出参（对象本身即详情） */
export interface ExecutionDetailData {
  /** 执行记录 ID */
  id: number
  /** 所属项目 ID */
  project_id: number
  /** 所属钩子 ID */
  hook_id: number
  /** 钩子服务标识 */
  hook_name: string
  /** 执行状态 */
  status: DeployStatus
  /** 触发来源 */
  trigger: ExecutionTrigger
  /** 触发方 IP */
  source_ip: string | null
  /** 本次部署镜像 */
  image: string
  /** 本次部署版本 */
  tag: string
  /** 开始时间（未开始为 null） */
  started_at: string | null
  /** 结束时间（未结束为 null） */
  finished_at: string | null
  /** 日志行数 */
  log_count: number
}

/** GET /v1/cd/executions/{execution_id}/logs 入参（query 传参） */
export interface GetExecutionLogsRequestData {
  /** 增量拉取：只返回 id 大于该值的日志行 */
  after_id?: number
  /** 单次条数（默认 200） */
  limit?: number
}

/** 执行日志行 */
export interface ExecutionLogItem {
  /** 日志行 ID（递增，用于增量拉取） */
  id: number
  /** 日志内容（单行） */
  line: string
  /** 日志级别 */
  level: ExecutionLogLevel
  /** 写入时间 */
  created_at: string
}

/** GET /v1/cd/executions/{execution_id}/logs 出参（按时间升序） */
export type GetExecutionLogsResponseData = ExecutionLogItem[]
