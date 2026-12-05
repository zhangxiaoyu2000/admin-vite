import type * as Cd from "./type"
import { request } from "@/http/axios"

/** 项目目录树（根树：文件夹树形嵌套 + 各文件夹下项目） */
export function getTreeApi() {
  return request<Cd.GetTreeResponseData>({
    url: "/v1/cd/tree",
    method: "get"
  })
}

/** 创建文件夹 */
export function createFolderApi(data: Cd.CreateFolderRequestData) {
  return request<Cd.FolderItem>({
    url: "/v1/cd/folders",
    method: "post",
    data
  })
}

/** 编辑文件夹（重命名/移动，均可选，提交才改） */
export function updateFolderApi(folderId: number, data: Cd.UpdateFolderRequestData) {
  return request<Cd.FolderItem>({
    url: `/v1/cd/folders/${folderId}`,
    method: "put",
    data
  })
}

/** 删除文件夹（非空时后端 400 拒绝，需先清空子项） */
export function deleteFolderApi(folderId: number) {
  return request<Cd.DeleteResponseData>({
    url: `/v1/cd/folders/${folderId}`,
    method: "delete"
  })
}

/** 创建项目（含目标服务器连接信息，敏感字段加密存储） */
export function createProjectApi(data: Cd.CreateProjectRequestData) {
  return request<Cd.ProjectDetailData>({
    url: "/v1/cd/projects",
    method: "post",
    data
  })
}

/** 编辑项目（全部可选；敏感字段空值/缺失=不修改） */
export function updateProjectApi(projectId: number, data: Cd.UpdateProjectRequestData) {
  return request<Cd.ProjectDetailData>({
    url: `/v1/cd/projects/${projectId}`,
    method: "put",
    data
  })
}

/** 删除项目（级联删除钩子与执行记录） */
export function deleteProjectApi(projectId: number) {
  return request<Cd.DeleteResponseData>({
    url: `/v1/cd/projects/${projectId}`,
    method: "delete"
  })
}

/** SSH 连接测试（不落库，业务失败返回 200 + ok=false） */
export function serverTestApi(data: Cd.ServerTestRequestData) {
  return request<Cd.ServerTestResponseData>({
    url: "/v1/cd/server/test",
    method: "post",
    data
  })
}

/** 项目下钩子列表 */
export function listHooksApi(projectId: number) {
  return request<Cd.ListHooksResponseData>({
    url: `/v1/cd/projects/${projectId}/hooks`,
    method: "get"
  })
}

/** 创建钩子（成功后自动触发一次环境检查并更新 last_check） */
export function createHookApi(projectId: number, data: Cd.CreateHookRequestData) {
  return request<Cd.HookItem>({
    url: `/v1/cd/projects/${projectId}/hooks`,
    method: "post",
    data
  })
}

/** 编辑钩子（同创建，全部可选） */
export function updateHookApi(hookId: number, data: Cd.UpdateHookRequestData) {
  return request<Cd.HookItem>({
    url: `/v1/cd/hooks/${hookId}`,
    method: "put",
    data
  })
}

/** 删除钩子 */
export function deleteHookApi(hookId: number) {
  return request<Cd.DeleteResponseData>({
    url: `/v1/cd/hooks/${hookId}`,
    method: "delete"
  })
}

/** 重置钩子 webhook 地址（旧 token 失效） */
export function resetHookWebhookApi(hookId: number) {
  return request<Cd.WebhookResetResponseData>({
    url: `/v1/cd/hooks/${hookId}/webhook-reset`,
    method: "post"
  })
}

/** 环境检查（镜像仓库连通性 + docker 检测，同步返回） */
export function hookCheckApi(hookId: number) {
  return request<Cd.HookCheckResponseData>({
    url: `/v1/cd/hooks/${hookId}/check`,
    method: "post"
  })
}

/** docker 安装（异步执行，受理即入队） */
export function dockerInstallApi(hookId: number) {
  return request<Cd.DockerInstallResponseData>({
    url: `/v1/cd/hooks/${hookId}/docker-install`,
    method: "post"
  })
}

/** 手动部署（可选覆盖默认 tag，受理即入队） */
export function deployHookApi(hookId: number, data?: { tag?: string }) {
  return request<Cd.DeployAcceptedResponseData>({
    url: `/v1/cd/hooks/${hookId}/deploy`,
    method: "post",
    data
  })
}

/** 项目执行记录列表（limit/offset 分页，可按钩子/状态筛选） */
export function listExecutionsApi(projectId: number, params?: Cd.ListExecutionsRequestData) {
  return request<Cd.ListExecutionsResponseData>({
    url: `/v1/cd/projects/${projectId}/executions`,
    method: "get",
    params
  })
}

/** 执行记录详情 */
export function getExecutionApi(executionId: number) {
  return request<Cd.ExecutionDetailData>({
    url: `/v1/cd/executions/${executionId}`,
    method: "get"
  })
}

/** 执行日志（按时间升序；after_id 增量拉取兜底） */
export function listExecutionLogsApi(executionId: number, params?: Cd.GetExecutionLogsRequestData) {
  return request<Cd.GetExecutionLogsResponseData>({
    url: `/v1/cd/executions/${executionId}/logs`,
    method: "get",
    params
  })
}
