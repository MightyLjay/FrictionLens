import { activeFlaws } from '@/lib/flags';

export const dynamic = 'force-dynamic';

/** Liveness plus the flaw switches in effect, used by the flaw detection script and tests. */
export function GET(): Response {
  return Response.json({ ok: true, flaws: activeFlaws() }, { headers: { 'Cache-Control': 'no-store' } });
}
