// Vitest settings shared by the packages. `withDb` adds the test database.
import path from 'node:path';
import { defineConfig, type ViteUserConfig } from 'vitest/config';
import { REPO_ROOT, TEST_ENV } from './env';

export function vitestConfig(opts: { withDb?: boolean; alias?: Record<string, string>; testTimeout?: number; include?: string[] } = {}): ViteUserConfig {
  return defineConfig({
    resolve: { alias: opts.alias ?? {} },
    test: {
      include: opts.include ?? ['test/**/*.test.ts'],
      env: { ...TEST_ENV },
      testTimeout: opts.testTimeout ?? 20_000,
      hookTimeout: 120_000,
      globalSetup: opts.withDb ? [path.join(REPO_ROOT, 'test-support', 'db-global-setup.ts')] : [],
      setupFiles: opts.withDb ? [path.join(REPO_ROOT, 'test-support', 'db-setup-file.ts')] : [],
      // Database suites share one database; files run one at a time to keep them independent.
      fileParallelism: !opts.withDb,
    },
  });
}

