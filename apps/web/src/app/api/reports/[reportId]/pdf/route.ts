import { loadReport, requestReportPdf } from '@/lib/reports';
import { getTenant } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** PDF status for a signed-in member: the download link, or "rendering" after queuing it. */
export async function GET(_req: Request, { params }: { params: Promise<{ reportId: string }> }) {
  const tenant = await getTenant();
  if (!tenant) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const loaded = await loadReport(tenant.ctx, (await params).reportId);
  if (!loaded) return Response.json({ error: 'Report not found' }, { status: 404 });
  return Response.json(await requestReportPdf(loaded), { headers: { 'Cache-Control': 'no-store' } });
}
