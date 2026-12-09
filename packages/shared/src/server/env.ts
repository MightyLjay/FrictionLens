// Typed, validated access to environment variables. Every variable is documented in .env.example.
import { z } from 'zod';

const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optional = z.preprocess(blank, z.string().trim().optional());
const withDefault = (value: string) => z.preprocess(blank, z.string().trim().default(value));
const bool = (fallback: boolean) =>
  z.preprocess((v) => {
    const s = blank(v);
    if (s === undefined) return fallback;
    return ['1', 'true', 'yes', 'on'].includes(String(s).trim().toLowerCase());
  }, z.boolean());
const num = (fallback: number) =>
  z.preprocess((v) => {
    const s = blank(v);
    return s === undefined ? fallback : Number(s);
  }, z.number().finite());

export const EnvSchema = z.object({
  NODE_ENV: z.preprocess(blank, z.enum(['development', 'production', 'test']).default('development')),
  APP_URL: z.preprocess(blank, z.string().url().default('http://localhost:3000')),
  DATABASE_URL: withDefault('postgresql://frictionlens:frictionlens@localhost:5432/frictionlens'),
  QUEUE_BACKEND: z.preprocess(blank, z.enum(['redis', 'postgres']).default('redis')),
  REDIS_URL: withDefault('redis://localhost:6379'),
  LOG_LEVEL: z.preprocess(blank, z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info')),

  AUTH_SECRET: optional,
  AUTH_GOOGLE_ID: optional,
  AUTH_GOOGLE_SECRET: optional,
  ADMIN_EMAILS: optional,
  ENCRYPTION_KEY: optional,

  RESEND_API_KEY: optional,
  EMAIL_FROM: withDefault('FrictionLens <noreply@frictionlens.app>'),

  LLM_PROVIDER: z.preprocess(blank, z.enum(['anthropic', 'replay']).default('anthropic')),
  ANTHROPIC_API_KEY: optional,
  AGENT_MODEL: withDefault('claude-sonnet-5-5'),
  FAST_MODEL: withDefault('claude-haiku-5-5'),
  REPORT_MODEL: withDefault('claude-sonnet-5-5'),
  AGENT_EFFORT: z.preprocess(blank, z.enum(['low', 'medium', 'high']).default('low')),
  MAX_RUN_COST_USD: num(0.75),
  MAX_RUN_MINUTES: num(10),

  STORAGE_DRIVER: z.preprocess(blank, z.enum(['s3', 'local']).default('s3')),
  S3_ENDPOINT: optional,
  S3_REGION: withDefault('us-east-1'),
  S3_BUCKET: withDefault('frictionlens-media'),
  S3_ACCESS_KEY_ID: optional,
  S3_SECRET_ACCESS_KEY: optional,
  S3_FORCE_PATH_STYLE: bool(true),
  LOCAL_STORAGE_DIR: withDefault('.local/storage'),

  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  STRIPE_PRICE_STARTER_MONTHLY: optional,
  STRIPE_PRICE_STARTER_ANNUAL: optional,
  STRIPE_PRICE_GROWTH_MONTHLY: optional,
  STRIPE_PRICE_GROWTH_ANNUAL: optional,
  STRIPE_PRICE_AGENCY_MONTHLY: optional,
  STRIPE_PRICE_AGENCY_ANNUAL: optional,

  SENTRY_DSN: optional,
  SENTRY_ENVIRONMENT: optional,

  WORKER_CONCURRENCY: num(2),
  WORKER_PORT: num(3003),
  WORKER_PUBLIC_IPS: optional,
  TEST_EMAIL_DOMAIN: withDefault('testers.frictionlens.app'),
  ALLOW_PRIVATE_TARGETS: bool(false),

  DEMO_SHOP_URL: withDefault('http://localhost:3002'),
  DEMO_SHOP_VERIFY_TOKEN: withDefault('demo-shop-public-token'),

  // Public live demo: one-click sandbox accounts limited to the demo shop, deleted after DEMO_SANDBOX_HOURS.
  DEMO_MODE: bool(false),
  DEMO_SANDBOX_HOURS: num(24),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

/** Parsed environment. Cached after the first call; call resetEnv() in tests after changing process.env. */
export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Invalid environment variables: ${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export function resetEnv(): void {
  cached = null;
}

export function isProduction(): boolean {
  return env().NODE_ENV === 'production';
}

export function adminEmails(): string[] {
  return (env().ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && adminEmails().includes(email.toLowerCase());
}

/** True on the public live demo (DEMO_MODE): visitors get throwaway sandboxes that test the demo shop only. */
export function demoMode(): boolean {
  return env().DEMO_MODE;
}

export function stripeConfigured(): boolean {
  return !!env().STRIPE_SECRET_KEY;
}

export function emailConfigured(): boolean {
  return !!env().RESEND_API_KEY;
}

export function googleAuthConfigured(): boolean {
  const e = env();
  return !!e.AUTH_GOOGLE_ID && !!e.AUTH_GOOGLE_SECRET;
}

export function sentryConfigured(): boolean {
  return !!env().SENTRY_DSN;
}

export function appUrl(path = ''): string {
  const base = env().APP_URL.replace(/\/+$/, '');
  return path ? `${base}${path.startsWith('/') ? '' : '/'}${path}` : base;
}

export function stripePriceId(plan: 'STARTER' | 'GROWTH' | 'AGENCY', interval: 'MONTHLY' | 'ANNUAL'): string | undefined {
  const key = `STRIPE_PRICE_${plan}_${interval}` as const;
  return env()[key];
}

/** Reverse lookup used by the Stripe webhook. */
export function planForStripePrice(
  priceId: string,
): { plan: 'STARTER' | 'GROWTH' | 'AGENCY'; interval: 'MONTHLY' | 'ANNUAL' } | null {
  for (const plan of ['STARTER', 'GROWTH', 'AGENCY'] as const) {
    for (const interval of ['MONTHLY', 'ANNUAL'] as const) {
      if (stripePriceId(plan, interval) === priceId) return { plan, interval };
    }
  }
  return null;
}
