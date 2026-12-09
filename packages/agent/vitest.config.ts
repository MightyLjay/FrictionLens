import path from 'node:path';
import { defineConfig, mergeConfig } from 'vitest/config';
import { vitestConfig } from '../../test-support/vitest-config';

// The integration test drives a real Chromium through the demo shop, which runs on its own port.
export default mergeConfig(
  vitestConfig({ testTimeout: 300_000 }),
  defineConfig({ test: { globalSetup: [path.resolve(import.meta.dirname, 'test/demo-shop-setup.ts')], fileParallelism: false } }),
);
