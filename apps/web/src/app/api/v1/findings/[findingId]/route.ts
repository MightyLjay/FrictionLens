// PATCH /api/v1/findings/{findingId}: change a finding's status (OPEN, RESOLVED or IGNORED).
import { prisma } from '@fl/db';
import { setFindingStatus } from '@fl/db/services';
import { UpdateFindingInputSchema } from '@fl/shared';
import { ApiError, assertId, findingResource, readJson, withApiKey } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: Promise<{ findingId: string }> }) {
  const { findingId } = await params;
  return withApiKey(req, async ({ ctx }) => {
    assertId(findingId, 'Finding');
    const input = UpdateFindingInputSchema.parse(await readJson(req));
    await setFindingStatus(ctx, [findingId], input.status);
    const finding = await prisma.finding.findFirst({ where: { id: findingId, organizationId: ctx.organizationId } });
    if (!finding) throw new ApiError(404, 'not_found', 'Finding not found.');
    return { body: findingResource(finding) };
  });
}
