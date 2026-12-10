import { existsSync } from 'node:fs';
import path from 'node:path';
import { withSentryConfig } from '@sentry/nextjs/config';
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

// Readable browser stack traces in Sentry: with SENTRY_AUTH_TOKEN (plus SENTRY_ORG and
// SENTRY_PROJECT) set at build time, the build uploads its source maps to Sentry, then deletes the
// browser ones so they are never served. Without a token the build is unchanged.
export default process.env.SENTRY_AUTH_TOKEN
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      sentryUrl: process.env.SENTRY_URL || undefined,
      silent: !process.env.CI,
      widenClientFileUpload: true,
      sourcemaps: { delete: true },
      telemetry: false,
    })
  : nextConfig;
