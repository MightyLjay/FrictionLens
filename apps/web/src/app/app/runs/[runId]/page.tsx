import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReplayViewer } from '@/components/replay/replay-viewer';
import { loadReplay } from '@/lib/replay';
import { requireTenant } from '@/lib/session';
import { param, type SearchParams } from '@/lib/utils';
import { cancelRunAction, retryRunAction } from '../actions';

export const metadata: Metadata = { title: 'Replay' };

export default async function RunReplayPage({ params, searchParams }: { params: Promise<{ runId: string }>; searchParams: SearchParams }) {
  const { ctx } = await requireTenant();
  const { runId } = await params;
  const stepParam = param((await searchParams).step);
  const initialStep = stepParam != null && /^\d+$/.test(stepParam) ? Number(stepParam) : null;
  const payload = await loadReplay(ctx, runId);
  if (!payload) notFound();
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Link href="/app" className="hover:text-foreground">
          Sites
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/app/sites/${payload.run.siteId}`} className="hover:text-foreground">
          {payload.site.name}
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/app/sites/${payload.run.siteId}/runs?batch=${payload.run.batchId}`} className="hover:text-foreground">
          Runs
        </Link>
        <span aria-hidden>/</span>
        <span className="text-foreground">Replay</span>
      </nav>
      <ReplayViewer
        key={`${runId}:${initialStep ?? ''}`}
        initial={payload}
        initialStep={initialStep}
        retry={retryRunAction.bind(null, runId)}
        cancel={cancelRunAction.bind(null, runId)}
      />
    </>
  );
}
