# FrictionLens worker: runs the persona browser sessions, report PDFs, alerts and maintenance.
# Built on Playwright's official image, which ships Chromium 1.65.2 and every system library
# it needs. Build from the repository root:
#   docker build -f apps/worker/Dockerfile -t frictionlens-worker .
# Run (configure with env vars, see DEPLOY.md):
#   docker run --init --ipc=host --env-file .env.production -p 3003:3003 frictionlens-worker
FROM mcr.microsoft.com/playwright:v1.65.2-noble

ENV NODE_ENV=production \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=1 \
    NEXT_TELEMETRY_DISABLED=1 \
    # Browsers are already in the image; never download them again.
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# Playwright's image ships Node without corepack, so pnpm comes from npm.
RUN npm install -g pnpm@10.34.9

WORKDIR /app

# Manifests first so the dependency layer is cached between code changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
# Every workspace manifest, so the lockfile matches; only the worker's dependencies are installed.
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/demo-shop/package.json apps/demo-shop/
COPY packages/agent/package.json packages/agent/
COPY packages/db/package.json packages/db/
COPY packages/emails/package.json packages/emails/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "@fl/worker..." \
 && pnpm rebuild --filter "@fl/worker..."

COPY apps/worker apps/worker
COPY packages packages
# The Prisma client is generated at build time; prisma.config.ts only needs a syntactically valid URL here.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @fl/db generate \
 && chown -R pwuser:pwuser /app

USER pwuser
WORKDIR /app/apps/worker
EXPOSE 3003
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.WORKER_PORT||3003)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "/app/node_modules/tsx/dist/cli.mjs", "src/index.ts"]
