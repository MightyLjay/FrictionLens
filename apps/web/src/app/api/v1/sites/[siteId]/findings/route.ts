// GET /api/v1/sites/{siteId}/findings?status=OPEN&severity=&category=&limit=&cursor=
import { z } from 'zod';
import { prisma } from '@fl/db';
import { FindingFiltersSchema } from '@fl/shared';
import { ApiError, assertId, findingResource, withApiKey } from '@/lib/api';

export const dynamic = 'force-dynamic';

const QuerySchema = FindingFiltersSchema.extend({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z
    .string()
    .regex(/^[a-z0-9]{10,40}$/i, 'cursor must be a nextCursor value from a previous page')
    .optional(),
});

export async function GET(req: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  return withApiKey(req, async ({ ctx }) => {
    assertId(siteId, 'Site');
    const url = new URL(req.url);
    const query = QuerySchema.parse(Object.fromEntries([...url.searchParams.entries()].filter(([, v]) => v !== '')));
    const site = await prisma.site.findFirst({ where: { id: siteId, organizationId: ctx.organizationId }, select: { id: true } });
    if (!site) throw new ApiError(404, 'not_found', 'Site not found.');
    if (query.cursor) {
      const anchor = await prisma.finding.findFirst({ where: { id: query.cursor, siteId: site.id, organizationId: ctx.organizationId }, select: { id: true } });
      if (!anchor) throw new ApiError(400, 'invalid_request', 'cursor does not belong to this list.');
    }
    const rows = await prisma.finding.findMany({
      where: {
        organizationId: ctx.organizationId,
        siteId: site.id,
        ...(query.status ? { status: query.status } : {}),
        ...(query.severity ? { severity: query.severity } : {}),
        ...(query.category ? { category: query.category } : {}),
        ...(query.persona ? { personasAffected: { has: query.persona } } : {}),
        ...(query.page ? { pageUrl: { contains: query.page, mode: 'insensitive' as const } } : {}),
      },
      orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, query.limit);
    return {
      body: {
        data: page.map(findingResource),
        nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null,
      },
    };
  });
}
