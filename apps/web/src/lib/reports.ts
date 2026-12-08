// Loading reports for the dashboard (tenant-scoped) and the public share link, and
// requesting their PDF from the worker.
import { prisma, scoped, type Organization, type Report, type TenantContext } from '@fl/db';
import { workerStatus } from '@fl/db/services';
import { getPlanLimits, type ReportData } from '@fl/shared';
import { createLogger, getQueue, signedMediaPath } from '@fl/shared/server';

const log = createLogger('web.reports');

export interface LoadedReport {
  report: Report;
  data: ReportData;
  branding: { logoUrl: string | null; whiteLabel: boolean; watermark: boolean; name: string };
}

function brandingFor(data: ReportData, org: Pick<Organization, 'plan' | 'whiteLabelLogoUrl' | 'whiteLabelName' | 'name'>): LoadedReport['branding'] {
  // The watermark is frozen with the report; white-label follows the current plan so an
  // Agency customer's logo shows on every report they share. It applies once the
  // organization has set a logo or a white-label name (Settings → Organization).
  const whiteLabel = getPlanLimits(org.plan).whiteLabel && Boolean(org.whiteLabelLogoUrl || org.whiteLabelName);
  return {
    logoUrl: whiteLabel ? org.whiteLabelLogoUrl : null,
    whiteLabel,
    watermark: data.branding.watermark,
    name: whiteLabel ? org.whiteLabelName || org.name : 'FrictionLens',
  };
}

function asReportData(raw: unknown): ReportData | null {
  const d = raw as ReportData | null;
  return d && d.version === 1 && Array.isArray(d.topFindings) ? d : null;
}

export async function loadReport(ctx: Pick<TenantContext, 'organizationId'>, reportId: string): Promise<LoadedReport | null> {
  const report = await prisma.report.findFirst({ where: scoped(ctx, { id: reportId }), include: { organization: true } });
  if (!report) return null;
  const data = asReportData(report.data);
  if (!data) return null;
  const { organization, ...rest } = report;
  return { report: rest, data, branding: brandingFor(data, organization) };
}

export async function loadSharedReport(shareToken: string): Promise<LoadedReport | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(shareToken)) return null;
  const report = await prisma.report.findUnique({ where: { shareToken }, include: { organization: true } });
  if (!report) return null;
  const data = asReportData(report.data);
  if (!data) return null;
  const { organization, ...rest } = report;
  return { report: rest, data, branding: brandingFor(data, organization) };
}

export type PdfStatus = { status: 'ready'; url: string } | { status: 'pending'; message: string } | { status: 'unavailable'; message: string };

function pdfFileName(data: ReportData, report: Report): string {
  const slug = data.site.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';
  return `frictionlens-report-${slug}-${report.createdAt.toISOString().slice(0, 10)}.pdf`;
}

/** The PDF's download link when it is rendered; otherwise asks the worker to render it. */
export async function requestReportPdf({ report, data }: Pick<LoadedReport, 'report' | 'data'>): Promise<PdfStatus> {
  if (report.pdfUrl) {
    return { status: 'ready', url: signedMediaPath(report.pdfUrl, { ttlSeconds: 15 * 60, download: pdfFileName(data, report) }) };
  }
  const worker = await workerStatus();
  try {
    // One render request per report every two minutes, however often the button is polled.
    const bucket = Math.floor(Date.now() / 120_000);
    await (await getQueue('reports')).add(
      'pdf',
      { kind: 'pdf', reportId: report.id },
      { jobId: `report-pdf-${report.id}-ondemand-${bucket}`, attempts: 2, backoff: { type: 'exponential', delay: 15_000 } },
    );
  } catch (err) {
    log.error({ err: (err as Error).message, reportId: report.id }, 'could not queue the PDF render');
    return { status: 'unavailable', message: 'The job queue is not reachable, so the PDF cannot be rendered right now. Try again in a minute.' };
  }
  if (!worker.online) {
    return { status: 'unavailable', message: 'No worker is running, so the PDF cannot be rendered right now. It will be ready shortly after a worker starts.' };
  }
  return { status: 'pending', message: 'Rendering the PDF…' };
}
