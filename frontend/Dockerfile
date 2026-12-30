FROM node:22.23.4-bookworm-slim AS sources
RUN corepack enable && corepack prepare pnpm@10.26.2 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/package.json frontend/package.json
RUN pnpm install --frozen-lockfile --filter frontend
COPY frontend frontend
WORKDIR /app/frontend

FROM sources AS build
ARG VITE_BETTER_STACK_DSN
ARG VITE_BETTER_STACK_RUM_TOKEN
RUN pnpm build

FROM nginx:1.30.8-alpine AS production
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist/ /usr/share/nginx/html/
EXPOSE 80

FROM sources AS development
EXPOSE 5173
CMD ["pnpm", "dev"]
