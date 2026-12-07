import type * as Platform from "./type"
import { request } from "@/http/axios"

// #region 主机

/** 主机列表（含资源占用与盒子数） */
export function listPlatformHostsApi(config?: { skipErrorMessage?: boolean }) {
  return request<Platform.HostItem[]>({
    url: "/v1/platform/hosts",
    method: "get",
    ...config
  })
}

/** 生成主机注册令牌（一次性 bootstrap token，默认 24h 过期） */
export function createHostRegisterTokenApi(data: Platform.CreateHostRegisterTokenRequestData) {
  return request<Platform.CreateHostRegisterTokenResponseData>({
    url: "/v1/platform/hosts/register-token",
    method: "post",
    data
  })
}

/** 主机详情（单条主机 + 盒子里表） */
export function getPlatformHostApi(hostId: string) {
  return request<Platform.HostDetailItem>({
    url: `/v1/platform/hosts/${hostId}`,
    method: "get"
  })
}

/** 主机 drain 开关（停止接受新盒子，409 表示主机状态不允许） */
export function drainPlatformHostApi(hostId: string, data: Platform.DrainHostRequestData) {
  return request<Platform.DrainHostResponseData>({
    url: `/v1/platform/hosts/${hostId}/drain`,
    method: "post",
    data
  })
}

// #endregion

// #region 项目生命周期与盒子

/** 项目运行态详情（状态、承载主机、盒子状态、仓库与角色） */
export function getPlatformProjectApi(projectId: number, config?: { skipErrorMessage?: boolean }) {
  return request<Platform.PlatformProjectDetailItem>({
    url: `/v1/platform/projects/${projectId}`,
    method: "get",
    ...config
  })
}

/** 启动项目（幂等） */
export function startPlatformProjectApi(projectId: number) {
  return request<Platform.ProjectLifecycleResponseData>({
    url: `/v1/platform/projects/${projectId}/start`,
    method: "post"
  })
}

/** 暂停项目（幂等） */
export function pausePlatformProjectApi(projectId: number) {
  return request<Platform.ProjectLifecycleResponseData>({
    url: `/v1/platform/projects/${projectId}/pause`,
    method: "post"
  })
}

/** 销毁项目（幂等，删除工作区与凭证） */
export function destroyPlatformProjectApi(projectId: number) {
  return request<Platform.ProjectLifecycleResponseData>({
    url: `/v1/platform/projects/${projectId}/destroy`,
    method: "post"
  })
}

/** 盒子列表（全部主机） */
export function listPlatformBoxesApi() {
  return request<Platform.BoxItem[]>({
    url: "/v1/platform/boxes",
    method: "get"
  })
}

/** 删除已销毁的盒子（仅 destroyed 可删，409 表示状态不允许） */
export function deleteBoxApi(boxId: string) {
  return request<Platform.DeleteBoxResponseData>({
    url: `/v1/platform/boxes/${boxId}`,
    method: "delete"
  })
}

/** 迁移盒子（可指定目标主机，不传由平台调度） */
export function migratePlatformBoxApi(boxId: string, data: Platform.MigrateBoxRequestData) {
  return request<Platform.MigrateBoxResponseData>({
    url: `/v1/platform/boxes/${boxId}/migrate`,
    method: "post",
    data
  })
}

/** 盒子日志（平台内部下发 box.logs 命令并等待结果） */
export function getPlatformBoxLogsApi(boxId: string, params?: Platform.GetPlatformBoxLogsRequestData) {
  return request<Platform.BoxLogsResponseData>({
    url: `/v1/platform/boxes/${boxId}/logs`,
    method: "get",
    params
  })
}

/** 盒子资源统计（平台内部下发 box.stats 命令） */
export function getPlatformBoxStatsApi(boxId: string) {
  return request<Platform.BoxStatsItem>({
    url: `/v1/platform/boxes/${boxId}/stats`,
    method: "get"
  })
}

/** 项目角色运行态（agent-states，含当前 issue/PR） */
export function listAgentStatesApi(projectId: number) {
  return request<Platform.AgentStateItem[]>({
    url: `/v1/platform/projects/${projectId}/agent-states`,
    method: "get"
  })
}

// #endregion

// #region 成员与申请

/** 项目成员列表 */
export function listProjectMembersApi(projectId: number) {
  return request<Platform.ProjectMemberItem[]>({
    url: `/v1/platform/projects/${projectId}/members`,
    method: "get"
  })
}

/** 修改成员角色（最后一个 owner 不可降级，后端 409） */
export function updateProjectMemberRoleApi(projectId: number, userId: number, data: Platform.UpdateProjectMemberRequestData) {
  return request<Platform.UpdateProjectMemberResponseData>({
    url: `/v1/platform/projects/${projectId}/members/${userId}`,
    method: "patch",
    data
  })
}

/** 移除项目成员（最后一个 owner 不可移除，后端 409） */
export function removeProjectMemberApi(projectId: number, userId: number) {
  return request<void>({
    url: `/v1/platform/projects/${projectId}/members/${userId}`,
    method: "delete"
  })
}

/** 提交加入项目申请（重复申请 409） */
export function applyProjectMembershipApi(projectId: number, data: Platform.ApplyProjectMembershipRequestData) {
  return request<Platform.ApplyProjectMembershipResponseData>({
    url: `/v1/platform/projects/${projectId}/applications`,
    method: "post",
    data
  })
}

/** 项目申请列表（可按状态筛选） */
export function listProjectApplicationsApi(projectId: number, params?: Platform.ListProjectApplicationsRequestData) {
  return request<Platform.ProjectApplicationItem[]>({
    url: `/v1/platform/projects/${projectId}/applications`,
    method: "get",
    params
  })
}

/** 通过申请（可授予角色，默认 viewer） */
export function approveProjectApplicationApi(projectId: number, applicationId: number, data: Platform.ReviewProjectApplicationRequestData) {
  return request<Platform.ProjectApplicationReviewResponseData>({
    url: `/v1/platform/projects/${projectId}/applications/${applicationId}/approve`,
    method: "post",
    data
  })
}

/** 拒绝申请（role 入参可不传，409 表示已处理） */
export function rejectProjectApplicationApi(projectId: number, applicationId: number, data?: Platform.ReviewProjectApplicationRequestData) {
  return request<Platform.ProjectApplicationReviewResponseData>({
    url: `/v1/platform/projects/${projectId}/applications/${applicationId}/reject`,
    method: "post",
    data
  })
}

// #endregion

// #region 角色与技能

/** 角色模板列表 */
export function listRoleTemplatesApi() {
  return request<Platform.RoleTemplateItem[]>({
    url: "/v1/platform/role-templates",
    method: "get"
  })
}

/** 创建角色模板 */
export function createRoleTemplateApi(data: Platform.CreateRoleTemplateRequestData) {
  return request<Platform.RoleTemplateItem>({
    url: "/v1/platform/role-templates",
    method: "post",
    data
  })
}

/** 项目角色列表 */
export function listProjectRolesApi(projectId: number) {
  return request<Platform.ProjectRoleItem[]>({
    url: `/v1/platform/projects/${projectId}/roles`,
    method: "get"
  })
}

/** 新增项目角色（key 枚举见 05 §3.2） */
export function createProjectRoleApi(projectId: number, data: Platform.CreateProjectRoleRequestData) {
  return request<Platform.ProjectRoleItem>({
    url: `/v1/platform/projects/${projectId}/roles`,
    method: "post",
    data
  })
}

/** 修改项目角色（部分字段） */
export function updateProjectRoleApi(projectId: number, roleId: number, data: Platform.UpdateProjectRoleRequestData) {
  return request<Platform.ProjectRoleItem>({
    url: `/v1/platform/projects/${projectId}/roles/${roleId}`,
    method: "patch",
    data
  })
}

/** 技能列表 */
export function listSkillsApi() {
  return request<Platform.SkillItem[]>({
    url: "/v1/platform/skills",
    method: "get"
  })
}

/** 创建技能 */
export function createSkillApi(data: Platform.CreateSkillRequestData) {
  return request<Platform.SkillItem>({
    url: "/v1/platform/skills",
    method: "post",
    data
  })
}

/** 上传技能版本（multipart：version 文本 + manifest.yaml/package 文件，checksum 由服务端计算） */
export function uploadSkillVersionApi(skillId: string, formData: FormData) {
  return request<Platform.SkillVersionItem>({
    url: `/v1/platform/skills/${skillId}/versions`,
    method: "post",
    data: formData,
    headers: { "Content-Type": "multipart/form-data" }
  })
}

/** 下载技能版本包（二进制，返回 Blob） */
export function downloadSkillVersionApi(skillId: string, version: string) {
  return request<Blob>({
    url: `/v1/platform/skills/${skillId}/versions/${version}/download`,
    method: "get",
    responseType: "blob"
  })
}

// #endregion

// #region 审计 / 事件中心

/** 审计日志列表（分页 + 条件筛选，detail 已脱敏） */
export function listAuditLogsApi(params?: Platform.ListAuditLogsRequestData) {
  return request<Platform.AuditLogListResponseData>({
    url: "/v1/platform/audit-logs",
    method: "get",
    params
  })
}

/** 事件中心列表（可按类型/投递状态/项目筛选） */
export function listPlatformEventsApi(params?: Platform.ListPlatformEventsRequestData) {
  return request<Platform.PlatformEventListResponseData>({
    url: "/v1/platform/events",
    method: "get",
    params
  })
}

/** 事件投递明细（claim/ack 状态） */
export function getPlatformEventDeliveriesApi(eventId: string) {
  return request<Platform.EventDeliveriesResponseData>({
    url: `/v1/platform/events/${eventId}/deliveries`,
    method: "get"
  })
}

// #endregion

// #region Issue / PR 聚合

/** 项目仓库列表 */
export function listProjectReposApi(projectId: number) {
  return request<Platform.ProjectRepoItem[]>({
    url: `/v1/platform/projects/${projectId}/repos`,
    method: "get"
  })
}

/** 从项目仓库配置与 GitHub App 授权仓库重新同步（P0-03） */
export function syncProjectReposApi(projectId: number) {
  return request<{ synced?: number }>({
    url: `/v1/platform/projects/${projectId}/repos/sync`,
    method: "post"
  })
}

/** 拉取指定仓库的 issues/pulls 快照（P0-03，需要 GitHub App 凭证） */
export function syncRepoSnapshotsApi(projectId: number, repoId: number) {
  return request<{ repo_id: number, full_name: string, issues: number, pulls: number }>({
    url: `/v1/platform/projects/${projectId}/repos/${repoId}/sync`,
    method: "post"
  })
}

/** 仓库 Issue 列表（state/limit/offset 分页） */
export function listRepoIssuesApi(projectId: number, repoId: number, params?: Platform.ListRepoIssuesRequestData) {
  return request<Platform.ListRepoIssuesResponseData>({
    url: `/v1/platform/projects/${projectId}/repos/${repoId}/issues`,
    method: "get",
    params
  })
}

/** Issue 详情（含关联 agent 状态） */
export function getRepoIssueApi(projectId: number, repoId: number, number: number) {
  return request<Platform.RepoIssueDetailItem>({
    url: `/v1/platform/projects/${projectId}/repos/${repoId}/issues/${number}`,
    method: "get"
  })
}

/** 仓库 PR 列表（state/limit/offset 分页，含 head_sha、mergeable） */
export function listRepoPullsApi(projectId: number, repoId: number, params?: Platform.ListRepoPullsRequestData) {
  return request<Platform.ListRepoPullsResponseData>({
    url: `/v1/platform/projects/${projectId}/repos/${repoId}/pulls`,
    method: "get",
    params
  })
}

/** PR 详情（含 checks 与关联 agent 状态） */
export function getRepoPullApi(projectId: number, repoId: number, number: number) {
  return request<Platform.RepoPullDetailItem>({
    url: `/v1/platform/projects/${projectId}/repos/${repoId}/pulls/${number}`,
    method: "get"
  })
}

// #endregion

// #region 发版

/** 创建发版（按仓库指定提交，受理即返回 requested） */
export function createProjectReleaseApi(projectId: number, data: Platform.CreateProjectReleaseRequestData) {
  return request<Platform.CreateProjectReleaseResponseData>({
    url: `/v1/platform/projects/${projectId}/releases`,
    method: "post",
    data
  })
}

/** 项目发版列表（limit/offset 分页） */
export function listProjectReleasesApi(projectId: number, params?: Platform.ListProjectReleasesRequestData) {
  return request<Platform.ReleaseItem[]>({
    url: `/v1/platform/projects/${projectId}/releases`,
    method: "get",
    params
  })
}

/** 发版详情 */
export function getPlatformReleaseApi(releaseId: number) {
  return request<Platform.ReleaseDetailItem>({
    url: `/v1/platform/releases/${releaseId}`,
    method: "get"
  })
}

// #endregion

// #region 平台设置

/** GitHub App 设置（私钥与 Secret 只返回是否已配置，不回显明文） */
export function getGithubAppSettingsApi() {
  return request<Platform.GithubAppSettingsItem>({
    url: "/v1/platform/github/app-settings",
    method: "get"
  })
}

/** 更新 GitHub App 设置（private_key/webhook_secret 为空或缺省表示不修改） */
export function updateGithubAppSettingsApi(data: Platform.UpdateGithubAppSettingsRequestData) {
  return request<Platform.GithubAppSettingsItem>({
    url: "/v1/platform/github/app-settings",
    method: "put",
    data
  })
}

/** 生成 GitHub App 安装授权链接（project_id 可选，从项目页发起时携带） */
export function getGithubInstallUrlApi(projectId?: number) {
  return request<Platform.GithubInstallUrlResponseData>({
    url: "/v1/platform/github/install-url",
    method: "get",
    params: projectId === undefined ? undefined : { project_id: projectId }
  })
}

/** GitHub App 安装列表（骨架） */
export function listGithubInstallationsApi() {
  return request<Platform.GithubInstallationItem[]>({
    url: "/v1/platform/github/installations",
    method: "get"
  })
}

/** 记录 GitHub App 安装（骨架，仅保存 installation/owner/repos/状态） */
export function createGithubInstallationApi(data: Platform.CreateGithubInstallationRequestData) {
  return request<Platform.GithubInstallationItem>({
    url: "/v1/platform/github/installations",
    method: "post",
    data
  })
}

/** 指定 installation 授权范围内的仓库列表 */
export function listGithubInstallationReposApi(installationId: number) {
  return request<Platform.GithubInstallationReposResponseData>({
    url: `/v1/platform/github/installations/${installationId}/repos`,
    method: "get"
  })
}

/** 绑定 GitHub 仓库到项目（仓库须在 installation 授权范围内） */
export function bindProjectRepoApi(projectId: number, data: Platform.BindProjectRepoRequestData) {
  return request<Platform.ProjectRepoItem>({
    url: `/v1/platform/projects/${projectId}/repos`,
    method: "post",
    data
  })
}

/** 拉取指定项目仓库的 issues/pulls 快照（需要 GitHub App 凭证） */
export function syncProjectRepoApi(projectId: number, repoId: number) {
  return request<Platform.SyncProjectRepoResponseData>({
    url: `/v1/platform/projects/${projectId}/repos/${repoId}/sync`,
    method: "post"
  })
}

/** 为项目仓库生成 deploy key 并在 GitHub 登记公钥（私钥不返回管理端） */
export function createRepoDeployKeyApi(projectId: number, repoId: number) {
  return request<Platform.DeployKeyResponseData>({
    url: `/v1/platform/projects/${projectId}/repos/${repoId}/deploy-key`,
    method: "post"
  })
}

/** LLM 网关设置（出参脱敏，不含明文密钥） */
export function getLlmSettingsApi() {
  return request<Platform.LlmSettingsItem>({
    url: "/v1/platform/llm/settings",
    method: "get"
  })
}

/** 更新 LLM 网关设置（providers 可携带 api_key，仅写入） */
export function updateLlmSettingsApi(data: Platform.UpdateLlmSettingsRequestData) {
  return request<Platform.LlmSettingsItem>({
    url: "/v1/platform/llm/settings",
    method: "put",
    data
  })
}

// #endregion
