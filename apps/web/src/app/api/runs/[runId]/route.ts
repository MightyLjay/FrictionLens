import { loadReplay } from '@/lib/replay';
import { getTenant } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Live replay data, polled every 2 seconds by the replay viewer while a run is in progress. */
export async function GET(_req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const tenant = await getTenant();
  if (!tenant) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const payload = await loadReplay(tenant.ctx, (await params).runId);
  if (!payload) return Response.json({ error: 'Run not found' }, { status: 404 });
  return Response.json(payload, { headers: { 'Cache-Control': 'no-store' } });
}
