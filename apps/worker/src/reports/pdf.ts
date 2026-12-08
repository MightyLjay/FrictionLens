// Renders the report page to an A4 PDF with Playwright (section 9). The worker opens the
// web app's public share page in print mode, so the PDF matches the web report.
import { getBrowser } from '@fl/agent';
import { prisma } from '@fl/db';
import { appUrl, storage, storageKeys } from '@fl/shared/server';

export async function renderReportPdf(reportId: string): Promise<string> {
  const report = await prisma.report.findUniqueOrThrow({ where: { id: reportId } });
  const browser = await getBrowser();
  const context = await browser.newContext({ viewport: { width: 1100, height: 1500 }, deviceScaleFactor: 1, locale: 'en-US' });
  try {
    const page = await context.newPage();
    const url = appUrl(`/r/${report.shareToken}?print=1`);
    const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
    if (!res || !res.ok()) throw new Error(`The report page returned HTTP ${res?.status() ?? 'no response'} (${url}). Is the web app running at APP_URL?`);
    await page.emulateMedia({ media: 'print' });
    // Wait for screenshots to finish loading so they are in the PDF.
    await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete), undefined, { timeout: 20_000 }).catch(() => undefined);
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' },
    });
    const key = storageKeys.reportPdf(report.organizationId, report.id);
    await storage().put(key, pdf, 'application/pdf');
    await prisma.$transaction([
      prisma.report.update({ where: { id: report.id }, data: { pdfUrl: key, pdfGeneratedAt: new Date() } }),
      prisma.usageEvent.create({ data: { organizationId: report.organizationId, kind: 'PDF', quantity: 1, costUsd: 0 } }),
    ]);
    return key;
  } finally {
    await context.close().catch(() => undefined);
  }
}
