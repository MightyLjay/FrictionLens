// Environment shared by every Vitest project and the Playwright end-to-end test.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Reads the repo's .env without changing process.env (values in process.env win). */
export function rootEnv(): Record<string, string> {
  const file = path.join(REPO_ROOT, '.env');
  const out: Record<string, string> = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m?.[1]) continue;
    out[m[1]] = (m[2] ?? '').replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

const FALLBACK_URL = 'postgresql://frictionlens:frictionlens@localhost:5432/frictionlens';

/**
 * Tests never touch the development database: they use TEST_DATABASE_URL, or DATABASE_URL with
 * "_test" added to the database name (created and migrated on first use).
 */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const base = process.env.DATABASE_URL || rootEnv().DATABASE_URL || FALLBACK_URL;
  const url = new URL(base);
  const name = url.pathname.replace(/^\//, '') || 'frictionlens';
  url.pathname = `/${name.endsWith('_test') ? name : `${name}_test`}`;
  return url.toString();
}

/** Fixed, test-only secrets and switches. */
export const TEST_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  QUEUE_BACKEND: 'postgres',
  STORAGE_DRIVER: 'local',
  LOCAL_STORAGE_DIR: '.local/test-storage',
  ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  AUTH_SECRET: 'test-only-auth-secret-not-for-production-use',
  APP_URL: 'http://localhost:3000',
  ALLOW_PRIVATE_TARGETS: 'true',
  RESEND_API_KEY: '',
  STRIPE_SECRET_KEY: '',
  SENTRY_DSN: '',
  LLM_PROVIDER: 'replay',
  ADMIN_EMAILS: '',
};
