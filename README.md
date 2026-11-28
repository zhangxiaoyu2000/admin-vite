# 云服务器监控分析系统 · 前端（web-ui）

基于 [v3-admin-vite](https://github.com/un-pany/v3-admin-vite)（Vue 3 + TypeScript + Vite + Element Plus + Pinia）改造，对接本仓库 FastAPI 后端。

## 环境要求

- Node.js ≥ 20（本地开发/构建用，**服务器无需 Node**）
- **pnpm**（模板自带 `pnpm-lock.yaml`，精确锁版本；机器上已有 pnpm 11.5.3）
  - npm 10.x 安装本项目会触发 arborist `edgesOut` 解析崩溃，属 npm 已知 bug，**请勿用 npm install**
  - pnpm 11 需在 `pnpm-workspace.yaml` 用 `allowBuilds` 声明放行构建脚本（本项目已配置 esbuild / @parcel/watcher），否则报 `ERR_PNPM_IGNORED_BUILDS`
- registry 已在 `.npmrc` 固定为 npmmirror 国内镜像

> 若本机 npm/pnpm 配置了代理（`npm config get proxy`）且代理软件未开，安装会报 `ECONNREFUSED 127.0.0.1:xxxx`。
> 临时绕过：`$env:npm_config_userconfig="$env:TEMP\npmrc-noproxy"`（指向一个只含 registry 的干净 npmrc）后再执行安装。

## 常用命令

```bash
pnpm install            # 安装依赖（首次）
pnpm dev                # 开发：http://localhost:3333 ，接口直连后端（见 .env.development）
pnpm build              # 类型检查 + 构建，产物在 dist/
pnpm preview            # 本地预览构建产物
pnpm lint               # ESLint 自动修复
```

## 环境变量

| 变量 | 开发 | 生产 | 说明 |
|---|---|---|---|
| `VITE_APP_TITLE` | 云服务器监控分析系统 | 同左 | 页面标题（.env） |
| `VITE_BASE_URL` | `http://111.228.53.38:8000` | 空（同源） | 接口地址；后端 CORS 已放行 `*` |
| `VITE_PUBLIC_PATH` | `/` | `/web/` | 静态资源基础路径 |
| `VITE_ROUTER_HISTORY` | hash | hash | **必须 hash**，后端零改动即可刷新不 404 |

## 部署流程

```bash
pnpm build
# 把 dist/ 全部内容上传到服务器 /opt/server-monitor/web/（覆盖旧 index.html，assets/ 为新增）
# 后端 app.py 的 /web/* 路由已支持目录静态服务（含防目录穿越）
```

## 目录结构（相对 src/）

```
common/
  apis/            接口封装（monitor=健康/分析，system=用户/配置/黑名单）
  utils/           event-stream.ts(SSE 封装) / format.ts(格式化)
  components/      模板自带通用组件
pages/
  dashboard/       工作台：健康状态 + 快捷入口 + 账号信息
  monitor/
    realtime/      SSE 实时状态 + 告警事件日志（StatusOverview / EventLog 组件）
    analyze/       手动 AI 分析
  app/releases/    应用版本发布（骨架占位，等后端接口）
  system/          用户与角色 / 运行配置 / IP 黑名单（只读）
  login/           登录（已去掉验证码，对接 POST /login）
layouts/           框架布局（侧栏/标签页/主题）
router/            路由：constantRoutes + dynamicRoutes（按 perms 控制）
pinia/stores/      user / permission / settings / tags-view / app
http/axios.ts      响应拦截器已改为适配 FastAPI（无 code 信封，错误在 detail）
```

## 权限模型

路由 `meta.permissions` 与 JWT `perms` 一一对应：

| 权限标识 | 控制的页面 |
|---|---|
| `status` | 工作台、实时状态 |
| `analyze` | AI 智能分析 |
| `events` | （SSE 事件流接口本身） |
| `config` | 应用发布、系统管理三页 |

admin 角色在后端天然获得全部权限，viewer 仅 status+events。

## 后端待补接口（前端已留好位置）

1. **历史趋势查询**（collect_records 按时间范围）→ 实时页可加 ECharts 曲线
2. **分析记录列表**（analysis_records）→ 分析页可加历史回看
3. **应用发布**：上传 / 列表 / 下载（`pages/app/releases` 有设计草案）
4. **用户管理写接口**（当前 `/users` 只读）
