import { prisma } from '@fl/db';
import { queueHealthy } from '@fl/shared/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [db, queue] = await Promise.all([
    prisma.$queryRaw`select 1`.then(
      () => true,
      () => false,
    ),
    queueHealthy(),
  ]);
  const ok = db && queue;
  return Response.json(
    { ok, db, queue, time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } },
  );
}
