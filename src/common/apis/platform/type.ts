/** 平台管理（/v1/platform/*）接口类型定义（契约：contracts-api.md 三、平台浏览器 API；枚举以 04/05 原文为准） */

// #region 通用枚举

/** 主机状态（04 §3.1 host.heartbeat 的 status 枚举） */
export type HostStatus = "online" | "draining" | "offline"

/** 盒子状态（04 §6.1 box.state_changed 的 state 枚举） */
export type BoxState = "creating" | "starting" | "running" | "paused" | "stopping" | "stopped" | "migrating" | "destroying" | "destroyed" | "failed"

/** 项目运行状态（契约三未列枚举；按生命周期与需求 §6.5「项目显示 AI Box 离线」推定） */
export type ProjectStatus = "creating" | "running" | "paused" | "offline" | "destroyed" | "failed"

/** 角色 key（05 §3.2 roles[] 的 key 枚举） */
export type RoleKey = "requirement_analyst" | "frontend_dev" | "backend_dev" | "code_reviewer" | "release_manager"

/** 角色运行状态（05 §5.2 角色状态枚举） */
export type RoleState = "listening" | "analyzing" | "waiting_confirmation" | "planning" | "developing" | "waiting_pr" | "reviewing" | "waiting_merge" | "releasing" | "released" | "blocked" | "failed" | "finished"

/** 角色会话模式（05 §3.2 roles[].session） */
export type RoleSession = "on_demand" | "long_lived"

/** 项目成员角色（契约三·成员与申请） */
export type MemberRole = "owner" | "admin" | "developer" | "reviewer" | "viewer"

/** 项目申请状态（契约三·成员与申请） */
export type ApplicationStatus = "pending" | "approved" | "rejected"

/** Issue/PR 状态（契约三·Issue / PR 聚合的 state 查询值） */
export type RepoIssueState = "open" | "closed"

/** 发版状态（契约仅固定 requested；执行中/成功/失败值按平台实现推定） */
export type ReleaseStatus = "requested" | "running" | "success" | "failed"

/** GitHub App 安装状态（契约三·平台设置仅称「状态」，值按 GitHub App 语义推定） */
export type GithubInstallationStatus = "active" | "suspended" | "pending"

// #endregion

// #region 主机

/** 主机列表条目（GET /v1/platform/hosts） */
export interface HostItem {
  /** 主机 ID（host_<uuid>） */
  host_id: string
  /** 主机名 */
  host_name: string
  /** 操作系统 */
  os: string
  /** CPU 架构 */
  arch: string
  /** 主机状态 */
  status: HostStatus
  /** host-agent 版本 */
  agent_version: string
  /** Docker 版本 */
  docker_version: string
  /** 总 CPU 核数 */
  total_cpu_cores: number
  /** 已用 CPU 核数（盒子 + 系统） */
  used_cpu_cores: number
  /** 总内存（MiB） */
  total_memory_mb: number
  /** 已用内存（MiB，不含平台预留） */
  used_memory_mb: number
  /** 可用内存（MiB，total - reserved - used） */
  available_memory_mb: number
  /** 总磁盘（GiB） */
  total_disk_gb: number
  /** 可用磁盘（GiB） */
  available_disk_gb: number
  /** 主机上盒子数 */
  box_count: number
  /** 最近心跳时间（RFC3339 UTC） */
  last_heartbeat_at: string
}

/** 主机上的盒子摘要（04 §3.1 BoxBrief） */
export interface BoxBrief {
  /** 盒子 ID（box_<uuid>） */
  box_id: string
  /** 所属项目 ID */
  project_id: number
  /** 盒子状态 */
  state: BoxState
  /** 内存（MiB） */
  memory_mb: number
  /** CPU 核数 */
  cpu_cores: number
  /** 盒子代次（防双活） */
  generation: number
}

/** 主机详情（GET /v1/platform/hosts/{host_id}：单条主机 + 盒子里表） */
export interface HostDetailItem extends HostItem {
  /** 主机上的盒子列表（仅非 destroyed，5.1.6） */
  boxes: BoxBrief[]
  /** 运行中盒子数（5.1.6 增量） */
  active_box_count?: number
  /** 历史（已销毁）盒子数 */
  history_box_count?: number
  /** 历史盒子列表（state=destroyed） */
  history_boxes?: BoxBrief[]
}

/** POST /v1/platform/hosts/register-token 入参 */
export interface CreateHostRegisterTokenRequestData {
  /** 备注（可选，便于区分令牌用途） */
  note?: string
}

/** POST /v1/platform/hosts/register-token 出参（一次性令牌，仅此一次返回） */
export interface CreateHostRegisterTokenResponseData {
  /** 注册用 bootstrap token（一次性，过期即失效） */
  bootstrap_token: string
  /** 过期时间（RFC3339 UTC，默认 24h） */
  expires_at: string
}

/** POST /v1/platform/hosts/{host_id}/drain 入参 */
export interface DrainHostRequestData {
  /** 是否进入 drain（停止接受新盒子） */
  drain: boolean
}

/** POST /v1/platform/hosts/{host_id}/drain 出参 */
export interface DrainHostResponseData {
  /** 主机 ID */
  host_id: string
  /** drain 后的主机状态 */
  status: "draining"
}

// #endregion

// #region 项目生命周期与盒子

/** 项目运行态详情（GET /v1/platform/projects/{project_id}） */
export interface PlatformProjectDetailItem {
  /** 项目 ID（对应 cd_projects.id） */
  project_id: number
  /** 项目名称（仅展示） */
  name: string
  /** 项目运行状态 */
  status: ProjectStatus
  /** 承载项目的主机 ID */
  host_id: string
  /** 盒子状态 */
  box_status: BoxState
  /** 盒子代次（防双活） */
  generation: number
  /** 项目仓库列表 */
  repos: ProjectRepoItem[]
  /** 项目角色列表 */
  roles: ProjectRoleItem[]
}

/** POST /v1/platform/projects/{project_id}/start|pause|destroy 出参（幂等） */
export interface ProjectLifecycleResponseData {
  /** 项目 ID */
  project_id: number
  /** 操作后的项目状态 */
  status: ProjectStatus
}

/** 盒子列表条目（GET /v1/platform/boxes） */
export interface BoxItem {
  /** 盒子 ID（box_<uuid>） */
  box_id: string
  /** 所属项目 ID */
  project_id: number
  /** 所在主机 ID */
  host_id: string
  /** 盒子状态 */
  state: BoxState
  /** 盒子代次（防双活） */
  generation: number
  /** 内存（MiB） */
  memory_mb: number
  /** CPU 核数 */
  cpu_cores: number
  /** 最近心跳时间（RFC3339 UTC） */
  last_heartbeat_at: string
}

/** DELETE /v1/platform/boxes/{box_id} 出参（仅 destroyed 状态可删除） */
export interface DeleteBoxResponseData {
  /** 是否已删除 */
  deleted: boolean
}

/** POST /v1/platform/boxes/{box_id}/migrate 入参 */
export interface MigrateBoxRequestData {
  /** 目标主机 ID（可选，不传由平台调度） */
  target_host_id?: string
}

/** POST /v1/platform/boxes/{box_id}/migrate 出参 */
export interface MigrateBoxResponseData {
  /** 盒子 ID */
  box_id: string
  /** 新代次 */
  generation: number
  /** 迁移中的盒子状态 */
  state: "migrating"
}

/** GET /v1/platform/boxes/{box_id}/logs 查询参数 */
export interface GetPlatformBoxLogsRequestData {
  /** 末尾行数（默认 200） */
  tail?: number
  /** 起始时间（RFC3339 UTC） */
  since?: string
}

/** GET /v1/platform/boxes/{box_id}/logs 出参 */
export interface BoxLogsResponseData {
  /** 盒子 ID */
  box_id: string
  /** 日志行（按时间升序） */
  lines: string[]
  /** 是否因 tail 截断 */
  truncated: boolean
}

/** GET /v1/platform/boxes/{box_id}/stats 出参 */
export interface BoxStatsItem {
  /** 盒子 ID */
  box_id: string
  /** CPU 使用率（百分比） */
  cpu_percent: number
  /** 已用内存（MiB） */
  memory_used_mb: number
  /** 内存上限（MiB） */
  memory_limit_mb: number
  /** 已用磁盘（GiB，兼容旧契约整数） */
  disk_used_gb: number
  /** 已用磁盘（MiB，5.1.8 增量，避免 <1GiB 显示 0） */
  disk_used_mb?: number
  /** 磁盘用量是否已采集（false=未采集） */
  disk_known?: boolean
  /** 磁盘上限（GiB） */
  disk_limit_gb: number
  /** 网络接收字节数 */
  network_rx_bytes: number
  /** 网络发送字节数 */
  network_tx_bytes: number
}

/** 角色运行态条目（GET /v1/platform/projects/{project_id}/agent-states） */
export interface AgentStateItem {
  /** 角色 key */
  role: RoleKey
  /** 所属仓库 ID */
  repo_id: number
  /** agent 会话 ID */
  session_id: string
  /** 角色状态 */
  state: RoleState
  /** 当前 issue 编号（无则为 null） */
  issue: number | null
  /** 当前 PR 编号（无则为 null） */
  pr: number | null
  /** 状态说明 */
  message: string
  /** 最近更新时间（RFC3339 UTC） */
  updated_at: string
}

// #endregion

// #region 成员与申请

/** 项目成员条目（GET /v1/platform/projects/{project_id}/members） */
export interface ProjectMemberItem {
  /** 用户 ID */
  user_id: number
  /** 用户名 */
  username: string
  /** 成员角色 */
  role: MemberRole
  /** 加入时间（RFC3339 UTC） */
  joined_at: string
}

/** PATCH /v1/platform/projects/{project_id}/members/{user_id} 入参 */
export interface UpdateProjectMemberRequestData {
  /** 新角色（owner/admin/developer/reviewer/viewer） */
  role: MemberRole
}

/** PATCH /v1/platform/projects/{project_id}/members/{user_id} 出参 */
export interface UpdateProjectMemberResponseData {
  /** 用户 ID */
  user_id: number
  /** 更新后的角色 */
  role: MemberRole
}

/** POST /v1/platform/projects/{project_id}/applications 入参 */
export interface ApplyProjectMembershipRequestData {
  /** 申请理由 */
  reason: string
}

/** POST /v1/platform/projects/{project_id}/applications 出参 */
export interface ApplyProjectMembershipResponseData {
  /** 申请 ID */
  application_id: number
  /** 申请状态（新建必为 pending） */
  status: "pending"
}

/** GET /v1/platform/projects/{project_id}/applications 查询参数 */
export interface ListProjectApplicationsRequestData {
  /** 按状态筛选（不传=全部） */
  status?: ApplicationStatus
}

/** 项目申请条目（GET /v1/platform/projects/{project_id}/applications） */
export interface ProjectApplicationItem {
  /** 申请 ID */
  application_id: number
  /** 申请人用户 ID */
  user_id: number
  /** 申请人用户名 */
  username: string
  /** 申请理由 */
  reason: string
  /** 申请状态 */
  status: ApplicationStatus
  /** 申请时间（RFC3339 UTC） */
  created_at: string
}

/** POST /v1/platform/projects/{project_id}/applications/{application_id}/approve|reject 入参 */
export interface ReviewProjectApplicationRequestData {
  /** 授予的项目角色（approve 时可选，默认 viewer；reject 时忽略） */
  role?: MemberRole
}

/** POST /v1/platform/projects/{project_id}/applications/{application_id}/approve|reject 出参 */
export interface ProjectApplicationReviewResponseData {
  /** 申请 ID */
  application_id: number
  /** 处理后的申请状态 */
  status: ApplicationStatus
}

/** 统一分页查询参数（审计/事件列表共用 limit/offset） */
export interface PlatformPageRequestData {
  /** 单页条数（默认 50） */
  limit?: number
  /** 偏移量（默认 0） */
  offset?: number
}

/** GET /v1/platform/audit-logs 查询参数 */
export interface ListAuditLogsRequestData extends PlatformPageRequestData {
  /** 操作者用户名 */
  actor?: string
  /** 动作标识（如 project.start） */
  action?: string
  /** 目标类型 */
  target_type?: string
  /** 结果 success|failed */
  result?: string
  /** 起始时间（RFC3339 / 日期） */
  start?: string
  /** 结束时间（RFC3339 / 日期） */
  end?: string
}

/** 审计日志条目（detail 已脱敏） */
export interface AuditLogItem {
  /** 审计 ID */
  id: number
  /** 操作者 */
  actor: string
  /** 动作 */
  action: string
  /** 目标类型 */
  target_type: string
  /** 目标 ID */
  target_id: string
  /** 结果 success|failed */
  result: string
  /** 调用方 IP */
  ip: string
  /** 明细（已脱敏） */
  detail: Record<string, unknown> | null
  /** 创建时间 */
  created_at: string
}

/** 审计日志分页出参 */
export interface AuditLogListResponseData {
  /** 总条数 */
  total: number
  /** 当前页 */
  items: AuditLogItem[]
}

/** GET /v1/platform/events 查询参数 */
export interface ListPlatformEventsRequestData extends PlatformPageRequestData {
  /** 事件类型（如 github.pr.merged） */
  type?: string
  /** 投递状态（pending|claimed|acked|failed） */
  status?: string
  /** 项目 ID */
  project_id?: number
}

/** 事件条目 */
export interface PlatformEventItem {
  /** 事件 ID（evt_<uuid>） */
  event_id: string
  /** 事件码（可选） */
  event_code?: string
  /** 命名空间 github|platform */
  namespace: string
  /** 事件类型 */
  type: string
  /** 项目 ID */
  project_id: number | null
  /** 仓库 ID */
  repo_id: number | null
  /** 仓库全名 */
  repo_full_name: string | null
  /** 资源类型 */
  resource_kind?: string | null
  /** 资源编号 */
  resource_number?: number | null
  /** 事件发生时间 */
  occurred_at: string
  /** 事件负载 */
  payload?: Record<string, unknown> | null
  /** 创建时间 */
  created_at?: string
  /** 订阅数（后端可能返回） */
  subscription_count?: number
  /** 投递数 */
  delivery_count?: number
  /** 已 ack 数 */
  acked_count?: number
  /** 失败数 */
  failed_count?: number
}

/** 事件分页出参 */
export interface PlatformEventListResponseData {
  /** 总条数 */
  total: number
  /** 当前页 */
  items: PlatformEventItem[]
}

/** 事件投递条目 */
export interface EventDeliveryItem {
  /** 投递 ID */
  id: number
  /** 事件 ID */
  event_id?: string
  /** 订阅 ID */
  subscription_id: string
  /** 盒子 ID */
  box_id: string
  /** 投递状态 pending|claimed|acked|failed */
  status: string
  /** 租约 token */
  claim_token?: string | null
  /** 租约到期时间 */
  lease_until?: string | null
  /** 创建时间 */
  created_at: string
  /** 领取时间 */
  claimed_at?: string | null
  /** ack 时间 */
  acked_at?: string | null
}

/** 事件投递出参（后端可能直接返回数组或 {total,items}） */
export type EventDeliveriesResponseData = EventDeliveryItem[] | { total: number, items: EventDeliveryItem[] }

// #endregion

// #region 角色与技能

/** 角色引用的技能版本（契约三·角色与技能：skills: [{ id, version }]） */
export interface RoleSkillRef {
  /** 技能 ID */
  id: string
  /** 技能版本 */
  version: string
}

/** 角色资源覆盖（契约三·项目创建扩展 resource：memory_mb/cpu_cores/disk_gb） */
export interface RoleResourceSpec {
  /** 内存（MiB） */
  memory_mb?: number
  /** CPU 核数 */
  cpu_cores?: number
  /** 磁盘（GiB） */
  disk_gb?: number
}

/** 角色模板条目（GET /v1/platform/role-templates） */
export interface RoleTemplateItem {
  /** 模板 ID */
  id: number
  /** 角色 key */
  key: RoleKey
  /** 模板名称 */
  name: string
  /** 预置技能 */
  skills: RoleSkillRef[]
  /** 会话模式 */
  session: RoleSession
  /** 模型策略 key */
  model_policy: string
  /** 权限点列表 */
  permissions: string[]
}

/** POST /v1/platform/role-templates 入参（结构同条目，id 由后端生成） */
export interface CreateRoleTemplateRequestData {
  /** 角色 key */
  key: RoleKey
  /** 模板名称 */
  name: string
  /** 预置技能（可选） */
  skills?: RoleSkillRef[]
  /** 会话模式（可选） */
  session?: RoleSession
  /** 模型策略 key（可选） */
  model_policy?: string
  /** 权限点列表（可选） */
  permissions?: string[]
}

/** 项目角色条目（GET /v1/platform/projects/{project_id}/roles） */
export interface ProjectRoleItem {
  /** 角色 ID */
  role_id: number
  /** 角色 key */
  key: RoleKey
  /** 是否启用 */
  enabled: boolean
  /** 绑定的技能版本 */
  skills: RoleSkillRef[]
  /** 绑定的仓库全名（空数组=项目全部） */
  repos: string[]
  /** 会话模式 */
  session: RoleSession
  /** 模型策略 key */
  model_policy: string
  /** 资源覆盖（可选） */
  resource?: RoleResourceSpec
}

/** POST /v1/platform/projects/{project_id}/roles 入参（结构同条目，role_id 由后端生成） */
export interface CreateProjectRoleRequestData {
  /** 角色 key */
  key: RoleKey
  /** 是否启用 */
  enabled: boolean
  /** 绑定的技能版本 */
  skills: RoleSkillRef[]
  /** 绑定的仓库全名（空数组=项目全部） */
  repos: string[]
  /** 会话模式 */
  session: RoleSession
  /** 模型策略 key */
  model_policy: string
  /** 资源覆盖（可选） */
  resource?: RoleResourceSpec
}

/** PATCH /v1/platform/projects/{project_id}/roles/{role_id} 入参（部分字段） */
export type UpdateProjectRoleRequestData = Partial<CreateProjectRoleRequestData>

/** 技能条目（GET /v1/platform/skills） */
export interface SkillItem {
  /** 技能 ID */
  id: string
  /** 技能名称 */
  name: string
  /** 技能说明 */
  description: string
  /** 最新版本号 */
  latest_version: string
}

/** POST /v1/platform/skills 入参 */
export interface CreateSkillRequestData {
  /** 技能 ID */
  id: string
  /** 技能名称 */
  name: string
  /** 技能说明 */
  description: string
}

/** 技能版本条目（POST /v1/platform/skills/{id}/versions，checksum 由服务端计算） */
export interface SkillVersionItem {
  /** 技能 ID */
  id: string
  /** 版本号 */
  version: string
  /** 包校验和（服务端计算） */
  checksum: string
  /** 包大小（字节） */
  size_bytes: number
}

// #endregion

// #region Issue / PR 聚合

/** 项目仓库条目（GET /v1/platform/projects/{project_id}/repos、POST .../repos 出参） */
export interface ProjectRepoItem {
  /** 平台仓库 ID */
  repo_id: number
  /** 仓库业务键（repo_xxx，绑定 GitHub 仓库后生成） */
  repo_key: string
  /** 仓库全名（owner/repo） */
  full_name: string
  /** 默认分支 */
  default_branch: string
  /** 是否私有 */
  private: boolean
  /** SSH clone URL（优先用于 Git 访问） */
  clone_url: string
}

/** GET /v1/platform/projects/{project_id}/repos/{repo_id}/issues 查询参数 */
export interface ListRepoIssuesRequestData {
  /** 状态筛选（不传=全部） */
  state?: RepoIssueState
  /** 单页条数 */
  limit?: number
  /** 偏移量 */
  offset?: number
}

/** Issue 条目（列表与详情共用字段） */
export interface RepoIssueItem {
  /** Issue 编号 */
  number: number
  /** 标题 */
  title: string
  /** 状态 */
  state: RepoIssueState
  /** 标签 */
  labels: string[]
  /** 指派人用户名 */
  assignees: string[]
  /** 最近更新时间（RFC3339 UTC） */
  updated_at: string
}

/** GET /v1/platform/projects/{project_id}/repos/{repo_id}/issues 出参（统一分页结构） */
export interface ListRepoIssuesResponseData {
  /** 符合条件的总条数 */
  total: number
  /** 当前页条目 */
  items: RepoIssueItem[]
}

/** Issue/PR 关联的 agent 状态（详情附加字段） */
export interface RepoAgentState {
  /** 当前处理角色 */
  role: RoleKey
  /** 角色状态 */
  state: RoleState
}

/** Issue 详情（列表字段 + 正文快照 + agent 状态） */
export interface RepoIssueDetailItem extends RepoIssueItem {
  /** 正文（markdown 快照） */
  body?: string
  /** GitHub 页面地址 */
  html_url?: string
  /** 创建时间（RFC3339 UTC） */
  created_at?: string
  /** 关联的 agent 状态 */
  agent: RepoAgentState
}

/** GET /v1/platform/projects/{project_id}/repos/{repo_id}/pulls 查询参数（同 issues） */
export type ListRepoPullsRequestData = ListRepoIssuesRequestData

/** PR 条目（结构同 issue，另含 head_sha、mergeable） */
export interface RepoPullItem {
  /** PR 编号 */
  number: number
  /** 标题 */
  title: string
  /** 状态 */
  state: RepoIssueState
  /** 标签 */
  labels: string[]
  /** 指派人用户名 */
  assignees: string[]
  /** 最近更新时间（RFC3339 UTC） */
  updated_at: string
  /** 头提交 SHA */
  head_sha: string
  /** 是否可合并 */
  mergeable: boolean
}

/** GET /v1/platform/projects/{project_id}/repos/{repo_id}/pulls 出参（统一分页结构） */
export interface ListRepoPullsResponseData {
  /** 符合条件的总条数 */
  total: number
  /** 当前页条目 */
  items: RepoPullItem[]
}

/** PR 检查项（契约称 checks，字段按 GitHub checks 语义） */
export interface RepoPullCheckItem {
  /** 检查项名称 */
  name: string
  /** 检查状态（如 queued/in_progress/completed） */
  status: string
  /** 结论（如 success/failure/neutral） */
  conclusion?: string
  /** 详情地址 */
  url?: string
}

/** PR 详情（列表字段 + 正文快照 + checks + agent 状态） */
export interface RepoPullDetailItem extends RepoPullItem {
  /** 正文（markdown 快照） */
  body?: string
  /** GitHub 页面地址 */
  html_url?: string
  /** 创建时间（RFC3339 UTC） */
  created_at?: string
  /** 检查项列表 */
  checks: RepoPullCheckItem[]
  /** 关联的 agent 状态 */
  agent: RepoAgentState
}

// #endregion

// #region 发版

/** POST /v1/platform/projects/{project_id}/releases 入参中的仓库项 */
export interface ReleaseRepoRequestData {
  /** 平台仓库 ID */
  repo_id: number
  /** 发版提交 */
  commit: string
}

/** POST /v1/platform/projects/{project_id}/releases 入参 */
export interface CreateProjectReleaseRequestData {
  /** 参与发版的仓库与提交 */
  repos: ReleaseRepoRequestData[]
  /** 发版说明（可选） */
  note?: string
}

/** POST /v1/platform/projects/{project_id}/releases 出参 */
export interface CreateProjectReleaseResponseData {
  /** 发版 ID */
  release_id: number
  /** 版本号 */
  version: string
  /** 受理状态（新建必为 requested） */
  status: "requested"
}

/** 发版下的仓库结果 */
export interface ReleaseRepoItem {
  /** 平台仓库 ID */
  repo_id: number
  /** 打出的 tag */
  tag: string
  /** 发版提交 */
  commit: string
  /** 该仓库发版状态 */
  status: ReleaseStatus
}

/** 发版条目（GET /v1/platform/projects/{project_id}/releases） */
export interface ReleaseItem {
  /** 发版 ID */
  release_id: number
  /** 版本号 */
  version: string
  /** 发版状态 */
  status: ReleaseStatus
  /** 创建时间（RFC3339 UTC） */
  created_at: string
  /** 各仓库发版结果 */
  repos: ReleaseRepoItem[]
}

/** GET /v1/platform/projects/{project_id}/releases 查询参数 */
export interface ListProjectReleasesRequestData {
  /** 单页条数 */
  limit?: number
  /** 偏移量 */
  offset?: number
}

/** 发版详情（GET /v1/platform/releases/{release_id}） */
export interface ReleaseDetailItem extends ReleaseItem {
  /** 发版说明（无则为 null） */
  note?: string | null
}

// #endregion

// #region 平台设置

/** GitHub App 设置（GET/PUT /v1/platform/github/app-settings；私钥与 Secret 只返回是否已配置） */
export interface GithubAppSettingsItem {
  /** GitHub App ID（未配置为 null） */
  app_id: number | null
  /** App 安装页 slug */
  app_slug: string
  /** 私钥是否已配置（私钥本身永不回显） */
  private_key_configured: boolean
  /** Webhook Secret 是否已配置（Secret 本身永不回显） */
  webhook_secret_configured: boolean
  /** 平台回调地址 */
  callback_url: string
}

/** PUT /v1/platform/github/app-settings 入参（private_key/webhook_secret 为空或缺省表示不修改） */
export interface UpdateGithubAppSettingsRequestData {
  /** GitHub App ID（正整数） */
  app_id: number
  /** App 安装页 slug */
  app_slug: string
  /** PEM 私钥（只写不读，空=不修改） */
  private_key?: string
  /** Webhook Secret（只写不读，空=不修改） */
  webhook_secret?: string
}

/** GET /v1/platform/github/install-url 出参（管理员从平台设置页生成安装授权链接） */
export interface GithubInstallUrlResponseData {
  /** GitHub App 安装页 URL */
  url: string
  /** 一次性 state（含 project_id 与 nonce） */
  state: string
}

/** installation 授权范围内的仓库条目（GET /v1/platform/github/installations/{id}/repos） */
export interface GithubRepoItem {
  /** 仓库全名（owner/repo） */
  full_name: string
  /** 是否私有 */
  private: boolean
  /** 默认分支 */
  default_branch: string
  /** SSH clone URL */
  clone_url: string
}

/** GET /v1/platform/github/installations/{installation_id}/repos 出参 */
export interface GithubInstallationReposResponseData {
  /** 授权仓库列表 */
  repos: GithubRepoItem[]
}

/** POST /v1/platform/projects/{project_id}/repos 入参 */
export interface BindProjectRepoRequestData {
  /** 仓库全名（owner/repo） */
  full_name: string
  /** 默认分支（缺省为 main） */
  default_branch?: string
  /** 是否私有（缺省 false） */
  private?: boolean
  /** SSH clone URL（优先） */
  clone_url?: string
}

/** POST /v1/platform/projects/{project_id}/repos/{repo_id}/sync 出参 */
export interface SyncProjectRepoResponseData {
  /** 平台仓库 ID */
  repo_id: number
  /** 仓库全名（owner/repo） */
  full_name: string
  /** 写入/更新的 issue 数 */
  issues: number
  /** 写入/更新的 PR 数 */
  pulls: number
}

/** POST /v1/platform/projects/{project_id}/repos/{repo_id}/deploy-key 出参（仅公钥，私钥永不下发管理端） */
export interface DeployKeyResponseData {
  /** 平台仓库 ID */
  repo_id: number
  /** 仓库业务键（repo_xxx） */
  repo_key: string
  /** Deploy Key 引用（dk_xxx） */
  deploy_key_ref: string
  /** OpenSSH 公钥 */
  public_key: string
  /** 创建时间（RFC3339 UTC） */
  created_at: string
}

/** GitHub App 安装条目（GET /v1/platform/github/installations） */
export interface GithubInstallationItem {
  /** GitHub App installation ID */
  installation_id: number
  /** 安装账户（组织或用户） */
  owner: string
  /** 授权的仓库全名 */
  repos: string[]
  /** 安装状态 */
  status: GithubInstallationStatus
  /** 创建时间（RFC3339 UTC） */
  created_at?: string
  /** 最近更新时间（RFC3339 UTC） */
  updated_at?: string
}

/** POST /v1/platform/github/installations 入参（骨架：记录安装信息） */
export interface CreateGithubInstallationRequestData {
  /** GitHub App installation ID */
  installation_id: number
  /** 安装账户（组织或用户） */
  owner: string
  /** 授权的仓库全名（可选） */
  repos?: string[]
}

/** LLM 供应商配置（更新入参；api_key 只写不读） */
export interface LlmProviderRequestData {
  /** 供应商标识（如 deepseek / opencode-go） */
  id: string
  /** 展示名 */
  name: string
  /** 网关基址 */
  base_url?: string
  /** 供应商密钥（仅提交，响应永不返回明文） */
  api_key?: string
  /** 是否启用 */
  enabled?: boolean
}

/** LLM 供应商配置（出参；契约三规定返回脱敏，故不含任何密钥字段） */
export interface LlmProviderItem {
  /** 供应商标识 */
  id: string
  /** 展示名 */
  name: string
  /** 网关基址 */
  base_url: string
  /** 是否启用 */
  enabled: boolean
  /** 密钥回显掩码（首尾各 4 位，中间 ******；只读） */
  api_key?: string
}

/** LLM 模型配置（05 §3.5 model_policy 的 provider/model 语义） */
export interface LlmModelItem {
  /** 模型标识 */
  id: string
  /** 所属供应商标识 */
  provider: string
  /** 模型名称 */
  name: string
  /** 最大 token 数 */
  max_tokens?: number
  /** 是否启用 */
  enabled?: boolean
}

/** LLM 预算配置（契约三仅约定为对象，具体键以平台实现为准） */
export interface LlmBudgets {
  /** 预算键值（金额、token 上限等） */
  [key: string]: number | string | boolean
}

/** GET/PUT /v1/platform/llm/settings 出参（密钥脱敏） */
export interface LlmSettingsItem {
  /** 供应商列表 */
  providers: LlmProviderItem[]
  /** 模型列表 */
  models: LlmModelItem[]
  /** 预算配置 */
  budgets: LlmBudgets
}

/** PUT /v1/platform/llm/settings 入参（providers 可携带 api_key，仅写入） */
export interface UpdateLlmSettingsRequestData {
  /** 供应商列表 */
  providers: LlmProviderRequestData[]
  /** 模型列表 */
  models: LlmModelItem[]
  /** 预算配置 */
  budgets: LlmBudgets
}

// #endregion
