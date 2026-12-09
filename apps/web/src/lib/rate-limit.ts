// Fixed-window rate limits stored in Postgres (works without Redis, and across web instances).
import { headers } from 'next/headers';
import { prisma } from '@fl/db';

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: Date;
}

export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowSeconds * 1000);
  const rows = await prisma.$queryRaw<{ count: number; expiresAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt") VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN EXCLUDED."expiresAt" ELSE "RateLimit"."expiresAt" END
    RETURNING "count", "expiresAt"`;
  const row = rows[0] ?? { count: 1, expiresAt };
  return { ok: row.count <= limit, remaining: Math.max(0, limit - row.count), resetAt: row.expiresAt };
}

/** Best-effort client IP from proxy headers (used only as a rate-limit key). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown';
}

/**
 * Checks one or more limits for a server action. Returns the error message to show when any
 * of them is exceeded, else null. Every limit is counted, so a blocked caller keeps paying.
 */
export async function limitExceeded(limits: { key: string; limit: number; windowSeconds: number }[], message: string): Promise<string | null> {
  const results = await Promise.all(limits.map((l) => rateLimit(l.key, l.limit, l.windowSeconds)));
  return results.every((r) => r.ok) ? null : message;
}

export const TOO_MANY = 'Too many attempts in a short time. Wait a few minutes and try again.';
