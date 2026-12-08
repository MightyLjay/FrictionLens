// POST /api/v1/sites/{siteId}/batches: start a test batch (for deploy hooks and CI).
import { createBatch } from '@fl/db/services';
import { CreateBatchInputSchema } from '@fl/shared';
import { assertId, batchResource, readJson, withApiKey } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  return withApiKey(req, async ({ ctx, apiKey }) => {
    assertId(siteId, 'Site');
    const input = CreateBatchInputSchema.parse(await readJson(req));
    const { batch } = await createBatch({
      organizationId: ctx.organizationId,
      siteId,
      triggeredBy: 'API',
      apiKeyId: apiKey.id,
      journeyIds: input.journeyIds,
      personaIds: input.personaIds,
      targetUrlOverride: input.targetUrlOverride ?? null,
      commitSha: input.commitSha ?? null,
    });
    return { status: 201, body: await batchResource(ctx.organizationId, batch.id) };
  });
}
