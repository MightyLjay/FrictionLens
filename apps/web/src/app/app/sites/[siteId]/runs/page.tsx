import { History, XCircle } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma, scoped, scopedOrBuiltIn, type Prisma } from '@fl/db';
import { RUN_STATUSES, RUN_STATUS_LABELS, formatDateTime, formatDuration, formatUsd, isRunFinished, type RunStatus } from '@fl/shared';
import { ConfusionBadge, RunStatusBadge } from '@/components/badges';
import { AutoRefresh } from '@/components/client';
import { EmptyState, Notice, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/field';
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table';
import { getSite } from '@/lib/data';
import { requireTenant } from '@/lib/session';
import { param, type SearchParams } from '@/lib/utils';
import { cancelBatchAction } from '../../../runs/actions';

export const metadata: Metadata = { title: 'Run history' };

const PAGE_SIZE = 50;

export default async function RunsPage({ params, searchParams }: { params: Promise<{ siteId: string }>; searchParams: SearchParams }) {
  const { ctx } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);
  const sp = await searchParams;
  const persona = param(sp.persona);
  const journey = param(sp.journey);
  const statusParam = param(sp.status);
  const status = (RUN_STATUSES as readonly string[]).includes(statusParam ?? '') ? (statusParam as RunStatus) : undefined;
  const from = param(sp.from);
  const to = param(sp.to);
  const batchId = param(sp.batch);
  const page = Math.max(1, Number(param(sp.page)) || 1);

  const createdAt: Prisma.DateTimeFilter = {};
  if (from && !Number.isNaN(Date.parse(from))) createdAt.gte = new Date(`${from}T00:00:00Z`);
  if (to && !Number.isNaN(Date.parse(to))) createdAt.lte = new Date(`${to}T23:59:59Z`);
  const where: Prisma.RunWhereInput = scoped(ctx, {
    siteId: site.id,
    ...(persona ? { personaId: persona } : {}),
    ...(journey ? { journeyId: journey } : {}),
    ...(status ? { status } : {}),
    ...(batchId ? { batchId } : {}),
    ...(Object.keys(createdAt).length ? { createdAt } : {}),
  });

  const [runs, total, personas, journeys, batch] = await Promise.all([
    prisma.run.findMany({
      where,
      include: { persona: { select: { name: true } }, journey: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    prisma.run.count({ where }),
    prisma.persona.findMany({ where: scopedOrBuiltIn(ctx), select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.journey.findMany({ where: scoped(ctx, { siteId: site.id }), select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    batchId ? prisma.testBatch.findFirst({ where: scoped(ctx, { id: batchId, siteId: site.id }), include: { report: { select: { id: true } } } }) : null,
  ]);
  const live = runs.some((r) => !isRunFinished(r.status));
  const query = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ persona, journey, status, from, to, batch: batchId })) if (v) q.set(k, v);
    q.set('page', String(p));
    return `?${q.toString()}`;
  };

  return (
    <>
      <AutoRefresh active={live} />
      <PageHeader title="Run history" description={`${total} run${total === 1 ? '' : 's'}${live ? ' · updating live' : ''}`} />

      {batch ? (
        <Notice
          tone={batch.status === 'FAILED' ? 'danger' : 'info'}
          className="mb-4"
          title={`Batch started ${formatDateTime(batch.createdAt)} · ${batch.status.toLowerCase()}`}
          action={
            <div className="flex gap-2">
              {batch.report ? (
                <Button asChild size="sm">
                  <Link href={`/app/reports/${batch.report.id}`}>Open report</Link>
                </Button>
              ) : null}
              {batch.status === 'QUEUED' || batch.status === 'RUNNING' ? (
                <form action={cancelBatchAction.bind(null, batch.id, site.id)}>
                  <Button type="submit" size="sm" variant="outline">
                    <XCircle aria-hidden /> Cancel batch
                  </Button>
                </form>
              ) : null}
              <Button asChild size="sm" variant="ghost">
                <Link href={`/app/sites/${site.id}/runs`}>Show all runs</Link>
              </Button>
            </div>
          }
        >
          {batch.report ? 'The report is ready.' : batch.status === 'COMPLETED' || batch.status === 'FAILED' ? 'The report is being built.' : 'Runs start as soon as a worker is free. Open any run to watch it live.'}
        </Notice>
      ) : null}

      <form method="get" className="mb-4 grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
        {batchId ? <input type="hidden" name="batch" value={batchId} /> : null}
        <div className="grid gap-1">
          <Label htmlFor="f-persona">Persona</Label>
          <Select id="f-persona" name="persona" defaultValue={persona ?? ''}>
            <option value="">All personas</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="f-journey">Journey</Label>
          <Select id="f-journey" name="journey" defaultValue={journey ?? ''}>
            <option value="">All journeys</option>
            {journeys.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="f-status">Outcome</Label>
          <Select id="f-status" name="status" defaultValue={status ?? ''}>
            <option value="">All outcomes</option>
            {RUN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {RUN_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="f-from">From</Label>
          <Input id="f-from" type="date" name="from" defaultValue={from ?? ''} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="f-to">To</Label>
          <Input id="f-to" type="date" name="to" defaultValue={to ?? ''} />
        </div>
        <div className="flex gap-2">
          <Button type="submit">Filter</Button>
          <Button asChild variant="ghost">
            <Link href={`/app/sites/${site.id}/runs`}>Reset</Link>
          </Button>
        </div>
      </form>

      {runs.length === 0 ? (
        <EmptyState icon={History} title="No runs match">
          {total === 0 && !persona && !journey && !status ? 'Press “Run tests now” on the overview to start your first batch.' : 'Try clearing the filters.'}
        </EmptyState>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <THead>
              <tr>
                <TH>Persona</TH>
                <TH>Journey</TH>
                <TH>Outcome</TH>
                <TH className="text-right">Steps</TH>
                <TH>Confusion</TH>
                <TH className="text-right">Duration</TH>
                <TH className="text-right">Cost</TH>
                <TH>Started</TH>
                <TH>
                  <span className="sr-only">Replay</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {runs.map((r) => (
                <TR key={r.id}>
                  <TD className="font-medium">{r.persona.name}</TD>
                  <TD>{r.journey.name}</TD>
                  <TD>
                    <RunStatusBadge status={r.status} />
                    {r.outcomeReason && r.status !== 'COMPLETED' ? (
                      <span className="mt-0.5 block max-w-xs truncate text-xs text-muted-foreground" title={r.outcomeReason}>
                        {r.outcomeReason}
                      </span>
                    ) : null}
                  </TD>
                  <TD className="text-right tabular-nums">{r.stepsCount}</TD>
                  <TD>
                    <ConfusionBadge value={r.avgConfusion} />
                  </TD>
                  <TD className="text-right tabular-nums">{formatDuration(r.durationMs)}</TD>
                  <TD className="text-right tabular-nums">{formatUsd(r.costUsd, { precise: true })}</TD>
                  <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(r.startedAt ?? r.createdAt)}</TD>
                  <TD>
                    <Link href={`/app/runs/${r.id}`} className="text-sm font-medium text-primary hover:underline">
                      {r.status === 'RUNNING' ? 'Watch live' : 'Replay'}
                    </Link>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
      {total > PAGE_SIZE ? (
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={query(page - 1)} className="text-primary hover:underline">← Newer</Link> : <span />}
          <span className="text-muted-foreground">
            Page {page} of {Math.ceil(total / PAGE_SIZE)}
          </span>
          {page * PAGE_SIZE < total ? <Link href={query(page + 1)} className="text-primary hover:underline">Older →</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
