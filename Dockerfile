# admin-vite 前端镜像
# 构建产物按 .env.production 挂在 /web/ 基础路径下，API 请求由 nginx 反代到后端容器
# 构建：docker build -t admin-vite .
# 运行：docker run -p 80:80 admin-vite  （需与后端同处一个网络，服务名 backend）

# ---------- 阶段 1：构建静态资源 ----------
FROM node:24-alpine AS build

WORKDIR /app

# 安装 pnpm（版本与 CI 保持一致）
RUN corepack enable && corepack prepare pnpm@11.5.3 --activate

# 先拷贝依赖清单以利用构建缓存
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# 再拷贝源码并按生产模式构建（产物位于 /app/dist，base=/web/）
COPY . .
RUN pnpm build

# ---------- 阶段 2：nginx 运行时 ----------
FROM nginx:1.29-alpine

# 去掉默认配置，启用自定义配置
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/app.conf

# 静态资源（/web/ 基础路径）
COPY --from=build /app/dist /usr/share/nginx/html/web

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:80/web/ || exit 1
