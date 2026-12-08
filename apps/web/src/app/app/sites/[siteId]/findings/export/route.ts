import { prisma, scoped } from '@fl/db';
import { CATEGORY_LABELS, SEVERITY_LABELS, FINDING_STATUS_LABELS, toCsv } from '@fl/shared';
import { findFindings, parseFindingFilters } from '@/lib/findings';
import { getTenant } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** CSV export of a site's findings, using the same filters as the findings board. */
export async function GET(req: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const tenant = await getTenant();
  if (!tenant) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const { siteId } = await params;
  const site = await prisma.site.findFirst({ where: scoped(tenant.ctx, { id: siteId }), select: { id: true, name: true } });
  if (!site) return Response.json({ error: 'Site not found' }, { status: 404 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const filters = parseFindingFilters(sp);
  const findings = await findFindings(tenant.ctx, site.id, filters, { ignoreStatus: sp.all === '1' });
  const origin = process.env.APP_URL ?? new URL(req.url).origin;

  const csv = toCsv(
    ['Title', 'Severity', 'Category', 'Status', 'Regressed', 'Source', 'Page', 'Personas affected', 'Occurrences', 'First seen', 'Last seen', 'Description', 'Suggested fix', 'Link'],
    findings.map((f) => [
      f.title,
      SEVERITY_LABELS[f.severity],
      CATEGORY_LABELS[f.category],
      FINDING_STATUS_LABELS[f.status],
      f.regressed ? 'yes' : 'no',
      f.source === 'AI' ? 'AI-generated' : 'Automatic check',
      f.pageUrl,
      f.personasAffected.join('; '),
      f.occurrences,
      f.firstSeenAt,
      f.lastSeenAt,
      f.description,
      f.suggestedFix,
      `${origin}/app/findings/${f.id}`,
    ]),
  );
  const slug = site.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="frictionlens-findings-${slug}-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
