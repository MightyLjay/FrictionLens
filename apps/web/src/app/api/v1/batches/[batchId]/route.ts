// GET /api/v1/batches/{batchId}: status, run counts, new findings, scores and the report link.
import { assertId, batchResource, withApiKey } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = await params;
  return withApiKey(req, async ({ ctx }) => ({ body: await batchResource(ctx.organizationId, assertId(batchId, 'Batch')) }));
}
