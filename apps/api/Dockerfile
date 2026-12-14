FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@12.28.0 --activate
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/worker/package.json ./apps/worker/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/ai/package.json ./packages/ai/package.json
COPY packages/integrations/package.json ./packages/integrations/package.json
COPY packages/automation/package.json ./packages/automation/package.json

RUN pnpm install --frozen-lockfile

COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm --filter @job-search/shared build \
  && pnpm --filter @job-search/database build \
  && pnpm --filter @job-search/ai build \
  && pnpm --filter @job-search/integrations build \
  && pnpm --filter @job-search/automation build \
  && pnpm --filter @job-search/api build \
  && chown -R node:node /app

USER node
ENV NODE_ENV=production
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1
CMD ["node", "apps/api/dist/main.js"]
