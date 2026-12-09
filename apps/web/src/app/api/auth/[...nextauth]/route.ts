import type { NextRequest } from 'next/server';
import { handlers } from '@/auth';
import { rateLimit } from '@/lib/rate-limit';

export const { GET } = handlers;

/** Sign-in POSTs are limited per client IP: they send email and create verification tokens. */
export async function POST(req: NextRequest): Promise<Response> {
  if (/\/signin\//.test(req.nextUrl.pathname)) {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
    const limited = await rateLimit(`auth-post:ip:${ip}`, 30, 60 * 60);
    if (!limited.ok) {
      const retryAfter = Math.max(1, Math.ceil((limited.resetAt.getTime() - Date.now()) / 1000));
      return new Response('Too many sign-in attempts. Try again later.', { status: 429, headers: { 'Retry-After': String(retryAfter) } });
    }
  }
  return handlers.POST(req);
}
