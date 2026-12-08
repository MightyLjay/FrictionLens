import { clientIp, rateLimit } from '@/lib/rate-limit';
import { loadSharedReport, requestReportPdf } from '@/lib/reports';

export const dynamic = 'force-dynamic';

/** PDF status for the public share link (anyone with the link can download the PDF). */
export async function GET(_req: Request, { params }: { params: Promise<{ shareToken: string }> }) {
  const limited = await rateLimit(`share-pdf:${await clientIp()}`, 60, 60);
  if (!limited.ok) return Response.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });
  const loaded = await loadSharedReport((await params).shareToken);
  if (!loaded) return Response.json({ error: 'Report not found' }, { status: 404 });
  return Response.json(await requestReportPdf(loaded), { headers: { 'Cache-Control': 'no-store' } });
}
