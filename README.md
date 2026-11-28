# 服务器监控管理平台前端

基于 Vue 3 的管理平台前端，对接独立的 FastAPI 监控后端，提供实时状态、AI 分析和系统管理页面。项目基于 [v3-admin-vite](https://github.com/un-pany/v3-admin-vite) 改造。

## 功能

- **工作台**：查看服务健康状态、账户信息和常用入口。
- **实时状态**：通过 SSE 接收服务器数据，展示 CPU、内存、磁盘和 inode 仪表，以及网络速率、磁盘挂载、服务和进程信息。网络趋势仅使用当前页面采集的最近数据，不是后端历史记录。
- **AI 智能分析**：手动触发服务器状态分析并查看结果。
- **消息中心**：通过右上角消息按钮进入隐藏页面，查看当前会话收到的告警和系统消息。消息保存在前端内存中，刷新后不保留，历史接口尚未接入。
- **系统管理**：查看用户与角色、运行配置和 IP 黑名单。
- **应用发布**：当前为规划中的占位页面，上传、列表及下载接口尚未接入。
- **权限与主题**：按后端权限控制动态菜单，默认使用黑暗主题，可手动切换。

## 技术栈

Vue 3、TypeScript、Vite、Element Plus、Pinia、Vue Router、Axios；使用 SSE 接收实时事件。

## 本地开发

需要 Node.js 20.19+ 或 22.12+，以及 pnpm。开发环境需要能够访问对应的 FastAPI 后端。

```bash
pnpm install
pnpm dev
```

默认开发地址为 `http://localhost:3333/`。依赖以 `pnpm-lock.yaml` 锁定；`pnpm-workspace.yaml` 已配置 pnpm 11 所需的依赖构建脚本许可。

其他命令：

```bash
pnpm build                 # 类型检查并构建生产静态文件
pnpm preview               # 预览构建产物
pnpm exec vitest run       # 运行测试
pnpm lint                  # ESLint 检查并自动修复
```

## 环境配置

| 变量 | 配置文件 | 当前配置 |
| --- | --- | --- |
| `VITE_APP_TITLE` | `.env` | 留空，页面标题不附加系统名称 |
| `VITE_ROUTER_HISTORY` | `.env` | `hash` 路由 |
| `VITE_BASE_URL` | `.env.development` | 开发环境使用配置的 FastAPI 地址 |
| `VITE_BASE_URL` | `.env.production` | 留空，生产环境与后端同源 |
| `VITE_PUBLIC_PATH` | `.env.development` | `/` |
| `VITE_PUBLIC_PATH` | `.env.production` | `/web/` |

开发前请按实际环境调整后端地址，并确保后端允许前端来源跨域访问。不要把密码、令牌或其他密钥写入前端环境变量：`VITE_` 变量会进入浏览器可访问的构建产物。

## 构建与部署

```bash
pnpm install --frozen-lockfile
pnpm build
```

构建产物位于 `dist/`。当前生产配置以 `/web/` 为资源路径、以同源地址访问 API。可在有 Node.js 的机器上构建，再将 `dist/` **内容**上传至 FastAPI 提供 `/web/` 静态服务的目录；服务器不需要安装 Node.js。若部署路径不同，需要修改 `VITE_PUBLIC_PATH` 并重新构建，同时配置静态文件服务。

项目使用 hash 路由；通过 FastAPI 提供静态文件时无需为每个前端路由额外配置服务端路径。

## 接口与权限

- 登录后按路由守卫建立全局 SSE 连接，离开实时状态页面不会主动断开；退出登录时关闭连接。
- SSE 连接使用 `/events?token=<JWT>` 鉴权。查询参数可能出现在访问日志中，部署时应注意保护日志并使用 HTTPS。
- HTTP 接口直接处理 FastAPI 返回的数据，错误信息使用 `detail`，不依赖统一的 `{ code, data }` 响应包装。
- 动态路由使用 `status`、`analyze`、`config` 等权限标识；`events` 用于事件流接口。最终访问权限以服务端校验为准。

## 目录结构

```text
src/
├── common/
│   ├── apis/             # 监控、系统和用户接口
│   ├── components/       # 通用组件，包括消息面板
│   ├── composables/      # 通用组合式函数
│   └── utils/            # SSE、格式化及其他工具
├── layouts/              # 页面布局、导航和侧栏
├── pages/
│   ├── dashboard/        # 工作台
│   ├── monitor/          # 实时状态、AI 分析
│   ├── message/          # 隐藏的消息中心
│   ├── system/           # 用户、配置、黑名单
│   ├── app/releases/     # 应用发布占位页
│   └── login/            # 登录
├── pinia/stores/         # 全局状态，包括 SSE
├── router/               # 路由与权限守卫
└── http/                 # HTTP 请求封装
```

## 来源与许可

本项目基于 [v3-admin-vite](https://github.com/un-pany/v3-admin-vite) 改造，原项目采用 MIT 协议。原版权声明和许可文本见 [LICENSE](./LICENSE)。第三方依赖可能使用不同许可，请在分发时分别核查。
