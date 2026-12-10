// Section 14 end-to-end test. Starts its own web app (:3100), demo shop (:3102) and worker
// (:3103, LLM_PROVIDER=replay) against the isolated test database, beside any `pnpm dev`
// servers. Run with `pnpm test:e2e` (Postgres must be running).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { REPO_ROOT, TEST_ENV, testDatabaseUrl } from '../test-support/env';

export const PORTS = { web: 3100, shop: 3102, worker: 3103 };
export const WEB_URL = `http://localhost:${PORTS.web}`;
const SHOP_URL = `http://localhost:${PORTS.shop}`;

// The config is loaded by the runner and again by each worker process; migrate only once.
if (!process.env.FL_E2E_DB_READY) {
  execFileSync(process.execPath, [path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(REPO_ROOT, 'e2e', 'prepare-db.ts')], {
    stdio: 'inherit',
    cwd: REPO_ROOT,
  });
  process.env.FL_E2E_DB_READY = '1';
}

const shared: Record<string, string> = {
  ...TEST_ENV,
  // Next.js dev servers expect NODE_ENV=development.
  NODE_ENV: 'development',
  LOG_LEVEL: 'warn',
  DATABASE_URL: testDatabaseUrl(),
  APP_URL: WEB_URL,
  AUTH_URL: WEB_URL,
  NEXT_PUBLIC_APP_URL: WEB_URL,
  DEMO_SHOP_URL: SHOP_URL,
  NEXT_DIST_DIR: '.next-e2e',
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_SENTRY_DSN: '',
  ANTHROPIC_API_KEY: '',
  AUTH_GOOGLE_ID: '',
  AUTH_GOOGLE_SECRET: '',
  STRIPE_WEBHOOK_SECRET: '',
  REDIS_URL: '',
};
const nextBin = path.join(REPO_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
const tsxBin = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const node = JSON.stringify(process.execPath);

export default defineConfig({
  testDir: '.',
  outputDir: 'test-results',
  timeout: 10 * 60_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // On CI, failures also appear as annotations on the GitHub run.
  reporter: [...(process.env.GITHUB_ACTIONS ? ([['github']] as const) : []), ['list'], ['html', { outputFolder: 'report', open: 'never' }]],
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    navigationTimeout: 120_000,
    actionTimeout: 30_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${node} ${JSON.stringify(nextBin)} dev --port ${PORTS.shop}`,
      cwd: path.join(REPO_ROOT, 'apps', 'demo-shop'),
      url: `${SHOP_URL}/api/health`,
      env: { ...shared, DEMO_FLAWS: 'all' },
      timeout: 240_000,
      reuseExistingServer: false,
    },
    {
      command: `${node} ${JSON.stringify(nextBin)} dev --port ${PORTS.web}`,
      cwd: path.join(REPO_ROOT, 'apps', 'web'),
      url: `${WEB_URL}/api/health`,
      env: shared,
      timeout: 240_000,
      reuseExistingServer: false,
    },
    {
      command: `${node} ${JSON.stringify(tsxBin)} src/index.ts`,
      cwd: path.join(REPO_ROOT, 'apps', 'worker'),
      url: `http://localhost:${PORTS.worker}/health`,
      env: { ...shared, WORKER_PORT: String(PORTS.worker), WORKER_CONCURRENCY: '2' },
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
