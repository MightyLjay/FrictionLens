import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { appUrl } from '@fl/shared/server';
import { CopyButton } from '@/components/client';
import { DownloadPdfButton } from '@/components/report/pdf-button';
import { ReportView } from '@/components/report/report-view';
import { loadReport } from '@/lib/reports';
import { requireTenant } from '@/lib/session';

export const metadata: Metadata = { title: 'Report' };

export default async function ReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { ctx } = await requireTenant();
  const loaded = await loadReport(ctx, (await params).reportId);
  if (!loaded) notFound();
  const { report, data } = loaded;
  const shareUrl = appUrl(`/r/${report.shareToken}`);

  return (
    <>
      <nav aria-label="Breadcrumb" className="no-print mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Link href="/app" className="hover:text-foreground">
          Sites
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/app/sites/${data.site.id}`} className="hover:text-foreground">
          {data.site.name}
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/app/sites/${data.site.id}/reports`} className="hover:text-foreground">
          Reports
        </Link>
      </nav>
      <ReportView
        loaded={loaded}
        mode="app"
        actions={
          <>
            <CopyButton value={shareUrl} label="Copy share link" />
            <DownloadPdfButton endpoint={`/api/reports/${report.id}/pdf`} />
          </>
        }
      />
      <p className="no-print mx-auto mt-6 max-w-5xl text-xs text-muted-foreground">
        Anyone with the share link can read this report and download its PDF, without signing in. It shows no replays and no account data.
      </p>
    </>
  );
}
