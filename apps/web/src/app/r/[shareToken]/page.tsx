import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DownloadPdfButton } from '@/components/report/pdf-button';
import { ReportView, reportTitle } from '@/components/report/report-view';
import { loadSharedReport } from '@/lib/reports';
import { param, type SearchParams } from '@/lib/utils';

type Props = { params: Promise<{ shareToken: string }>; searchParams: SearchParams };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const loaded = await loadSharedReport((await params).shareToken);
  return {
    title: loaded ? reportTitle(loaded.report, loaded.data) : 'Report not found',
    // Share links are unlisted: keep them out of search engines.
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

/** Public, read-only report. `?print=1` is the layout the worker renders to PDF. */
export default async function SharedReportPage({ params, searchParams }: Props) {
  const { shareToken } = await params;
  const print = param((await searchParams).print) === '1';
  const loaded = await loadSharedReport(shareToken);
  if (!loaded) notFound();

  return (
    <main id="main" className={print ? 'bg-white px-2 py-4' : 'px-4 py-8 sm:px-6'}>
      <ReportView
        loaded={loaded}
        mode={print ? 'print' : 'share'}
        actions={print ? undefined : <DownloadPdfButton endpoint={`/api/r/${shareToken}/pdf`} />}
      />
    </main>
  );
}
