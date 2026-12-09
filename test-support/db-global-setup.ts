// Vitest globalSetup for suites that need Postgres: creates the test database if it is missing
// and applies the migrations. When Postgres is not reachable the database suites are skipped
// with a warning, unless FL_REQUIRE_DB=1 (set it in CI) turns that into a failure.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { REPO_ROOT, testDatabaseUrl } from './env';

declare module 'vitest' {
  export interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

async function ensureDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString(), connectionTimeoutMillis: 3000 });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!exists.rowCount) await client.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
  } finally {
    await client.end();
  }
}

export function migrate(url: string): void {
  execFileSync(process.execPath, [path.join(REPO_ROOT, 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy'], {
    cwd: path.join(REPO_ROOT, 'packages', 'db'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}

export async function prepareTestDatabase(): Promise<string> {
  const url = testDatabaseUrl();
  try {
    await ensureDatabase(url);
  } catch (err) {
    const message = `Postgres is not reachable at ${new URL(url).host} (${(err as Error).message}).`;
    if (process.env.FL_REQUIRE_DB === '1' || process.env.CI) throw new Error(`${message} Start it with \`pnpm services\` or \`docker compose up -d\`.`);
    console.warn(`\n⚠ ${message} Database tests are SKIPPED. Start Postgres (\`pnpm services\`) to run them.\n`);
    return '';
  }
  migrate(url);
  return url;
}

export default async function setup(project: TestProject): Promise<void> {
  project.provide('testDatabaseUrl', await prepareTestDatabase());
}
