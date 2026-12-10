import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

const repoRoot = path.resolve(process.cwd(), '../..');
// All apps share the monorepo's root .env.
const rootEnv = path.join(repoRoot, '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// The public live demo (DEMO_MODE) runs on Hugging Face Spaces, whose page shows it in a frame.
const demoMode = ['1', 'true', 'yes', 'on'].includes((process.env.DEMO_MODE ?? '').trim().toLowerCase());

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  demoMode
    ? { key: 'Content-Security-Policy', value: "frame-ancestors 'self' https://huggingface.co" }
    : { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  // Tests run their own server next to `pnpm dev`; a separate build folder avoids the dev lock.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Only for the recorded demo's static export, which lives under a GitHub Pages project path.
  // Accepts "FrictionLens" or "/FrictionLens" (Git Bash rewrites a leading slash into a Windows path).
  basePath: process.env.NEXT_BASE_PATH ? `/${process.env.NEXT_BASE_PATH.replace(/^\/+|\/+$/g, '')}` : undefined,
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@fl/shared', '@fl/db', '@fl/emails'],
  serverExternalPackages: [
    '@prisma/client',
    '@prisma/adapter-pg',
    'pg',
    'bullmq',
    'ioredis',
    'pino',
    'stripe',
    'resend',
    '@aws-sdk/client-s3',
    '@aws-sdk/s3-request-presigner',
  ],
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
