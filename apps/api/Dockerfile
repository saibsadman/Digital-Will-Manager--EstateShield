FROM node:20-alpine

WORKDIR /app
RUN corepack enable

# Workspace files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

RUN pnpm install --frozen-lockfile

# App source
COPY apps/api ./apps/api

WORKDIR /app/apps/api
EXPOSE 4000

CMD ["pnpm", "dev"]