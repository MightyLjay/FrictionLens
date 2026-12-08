import { FileBarChart } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma, scoped } from '@fl/db';
import { BATCH_TRIGGER_LABELS, formatDateTime, formatMoney, formatPercent, healthBand } from '@fl/shared';
import { EmptyState, PageHeader } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table';
import { getSite } from '@/lib/data';
import { requireTenant } from '@/lib/session';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Reports' };

export default async function ReportsPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { ctx } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);
  const reports = await prisma.report.findMany({
    where: scoped(ctx, { siteId: site.id }),
    include: { batch: { select: { triggeredBy: true, commitSha: true, _count: { select: { runs: true } } } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return (
    <>
      <PageHeader title="Reports" description="One report per finished test batch. Each has a public share link and a PDF." />
      {reports.length === 0 ? (
        <EmptyState icon={FileBarChart} title="No reports yet">
          A report is created when a test batch finishes. Run tests from the site overview.
        </EmptyState>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <THead>
              <tr>
                <TH>Finished</TH>
                <TH>Trigger</TH>
                <TH className="text-right">Health</TH>
                <TH className="text-right">Success rate</TH>
                <TH className="text-right">Friction</TH>
                <TH className="text-right">Revenue at risk</TH>
                <TH className="text-right">Runs</TH>
                <TH>
                  <span className="sr-only">Open</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {reports.map((r) => {
                const band = healthBand(r.healthScore);
                return (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap">{formatDateTime(r.createdAt)}</TD>
                    <TD>
                      <span className="text-sm">{BATCH_TRIGGER_LABELS[r.batch.triggeredBy]}</span>
                      {r.batch.commitSha ? <Badge className="ml-1 font-mono">{r.batch.commitSha.slice(0, 7)}</Badge> : null}
                    </TD>
                    <TD className={cn('text-right font-medium tabular-nums', band === 'good' && 'text-success', band === 'poor' && 'text-sev-critical')}>
                      {Math.round(r.healthScore)}
                    </TD>
                    <TD className="text-right tabular-nums">{formatPercent(r.journeySuccessRate)}</TD>
                    <TD className="text-right tabular-nums">{Math.round(r.frictionScore)}</TD>
                    <TD className="text-right tabular-nums">
                      {r.estimatedMonthlyRevenueAtRisk != null ? `${formatMoney(r.estimatedMonthlyRevenueAtRisk, site.currency)}/mo` : '—'}
                    </TD>
                    <TD className="text-right tabular-nums">{r.batch._count.runs}</TD>
                    <TD>
                      <Link href={`/app/reports/${r.id}`} className="text-sm font-medium text-primary hover:underline">
                        Open
                      </Link>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </div>
      )}
    </>
  );
}
