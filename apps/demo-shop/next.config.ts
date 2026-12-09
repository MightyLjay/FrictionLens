import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

const repoRoot = path.resolve(process.cwd(), '../..');
// The demo shop reads its flaw switches (DEMO_FLAWS, FLAW_*) from the monorepo's root .env.
const rootEnv = path.join(repoRoot, '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  // Tests run their own server next to `pnpm dev`; a separate build folder avoids the dev lock.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  serverExternalPackages: ['sharp'],
  async rewrites() {
    // Ownership file for FrictionLens site verification.
    return [{ source: '/.well-known/frictionlens.txt', destination: '/api/frictionlens-verify' }];
  },
};

export default nextConfig;
