// The report (section 9), rendered the same way in the dashboard, on the public share
// link and in print mode (which the worker turns into the PDF).
import Link from 'next/link';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import type { Report } from '@fl/db';
import {
  BATCH_TRIGGER_LABELS,
  CATEGORY_LABELS,
  displayPath,
  formatDateTime,
  formatDuration,
  formatMoney,
  formatPercent,
  healthBand,
  type BatchTrigger,
  type ReportChange,
  type ReportData,
} from '@fl/shared';
import { signedMediaPath } from '@fl/shared/server';
import { SeverityBadge, SourceBadge } from '@/components/badges';
import { Logo, Stat } from '@/components/common';
import { HighlightedScreenshot } from '@/components/screenshot';
import { ResultsMatrix } from '@/components/site/results-matrix';
import { Badge } from '@/components/ui/badge';
import type { LoadedReport } from '@/lib/reports';
import { cn } from '@/lib/utils';

export type ReportMode = 'app' | 'share' | 'print';

/**
 * A heading `offset` levels deeper than in a standalone report, for pages that nest the report
 * under their own headings (the recorded demo puts it under an h2).
 */
function H({ level, offset, ...props }: { level: number; offset: number } & ComponentPropsWithoutRef<'h2'>) {
  const Tag = `h${Math.min(6, level + offset)}` as 'h2';
  return <Tag {...props} />;
}

function Section({ title, children, className, id, offset }: { title: string; children: ReactNode; className?: string; id?: string; offset: number }) {
  return (
    <section aria-labelledby={id} className={cn('mt-8', className)}>
      <H level={2} offset={offset} id={id} className="mb-3 text-lg font-semibold tracking-tight">
        {title}
      </H>
      {children}
    </section>
  );
}

function ChangeList({ title, items, empty, mode, tone, offset }: { title: string; items: ReportChange[]; empty: string; mode: ReportMode; tone: 'critical' | 'success' | 'accent'; offset: number }) {
  return (
    <div className="avoid-break rounded-lg border bg-card p-4">
      <H level={3} offset={offset} className="mb-2 flex items-center justify-between text-sm font-semibold">
        {title} <Badge tone={tone}>{items.length}</Badge>
      </H>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid gap-1.5 text-sm">
          {items.slice(0, 12).map((c) => (
            <li key={c.id} className="flex items-start gap-2">
              <SeverityBadge severity={c.severity} />
              {mode === 'app' ? (
                <Link href={`/app/findings/${c.id}`} className="hover:underline">
                  {c.title}
                </Link>
              ) : (
                <span>{c.title}</span>
              )}
            </li>
          ))}
          {items.length > 12 ? <li className="text-xs text-muted-foreground">and {items.length - 12} more</li> : null}
        </ul>
      )}
    </div>
  );
}

export function ReportView({ loaded, mode, actions, headingOffset = 0 }: { loaded: LoadedReport; mode: ReportMode; actions?: ReactNode; headingOffset?: number }) {
  const offset = headingOffset;
  const { report, data, branding } = loaded;
  const finished = data.batch.finishedAt ?? report.createdAt.toISOString();
  const band = healthBand(report.healthScore);
  const counted = data.counts.completed + data.counts.abandoned + data.counts.blocked;
  const open = data.counts.openFindings;
  const personaById = new Map(data.personas.map((p) => [p.id, p]));

  return (
    <article className="relative mx-auto max-w-5xl">
      {branding.watermark ? (
        <div className="report-watermark" aria-hidden>
          <span>FrictionLens Free</span>
        </div>
      ) : null}

      <header className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {branding.whiteLabel ? <Logo name={branding.name} logoUrl={branding.logoUrl} /> : <Logo />}
          <p className="mt-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">Usability report</p>
          <H level={1} offset={offset} className="text-2xl font-semibold tracking-tight break-words">{data.site.name}</H>
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="break-all">{data.batch.targetUrl}</span> · {formatDateTime(finished)} ·{' '}
            {BATCH_TRIGGER_LABELS[data.batch.triggeredBy as BatchTrigger] ?? data.batch.triggeredBy}
            {data.batch.commitSha ? ` · commit ${data.batch.commitSha.slice(0, 12)}` : ''}
          </p>
        </div>
        {actions && mode !== 'print' ? <div className="no-print flex flex-wrap gap-2">{actions}</div> : null}
      </header>

      <section aria-labelledby="summary" className="mt-6 rounded-lg border bg-card p-5">
        <H level={2} offset={offset} id="summary" className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
          Executive summary
          {data.summarySource === 'ai' ? (
            <Badge tone="accent" title="Written by the AI report model from the data below">
              AI-written
            </Badge>
          ) : null}
        </H>
        <p className="leading-relaxed">{report.executiveSummary}</p>
      </section>

      <section aria-label="Scores" className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Health score"
          value={<span className={cn(band === 'good' && 'text-success', band === 'poor' && 'text-sev-critical')}>{Math.round(report.healthScore)}</span>}
          hint="0–100, higher is better"
        />
        <Stat
          label="Journey success rate"
          value={counted ? formatPercent(report.journeySuccessRate) : '—'}
          hint={`${data.counts.completed} of ${counted} journeys completed`}
        />
        <Stat label="Friction score" value={Math.round(report.frictionScore)} hint="0–100, higher is worse" />
        <Stat
          label="Revenue at risk (rough estimate)"
          value={report.estimatedMonthlyRevenueAtRisk != null ? `${formatMoney(report.estimatedMonthlyRevenueAtRisk, data.site.currency)}/mo` : '—'}
          hint={report.estimatedMonthlyRevenueAtRisk != null ? data.revenue.formula : 'Needs monthly visitors, conversion rate and order value in site settings'}
        />
      </section>
      <p className="mt-2 text-xs text-muted-foreground">
        Open findings: {open.critical} critical, {open.high} high, {open.medium} medium, {open.low} low.
        {data.counts.errored ? ` ${data.counts.errored} run${data.counts.errored === 1 ? '' : 's'} ended with an error and ${data.counts.errored === 1 ? 'is' : 'are'} not counted.` : ''}
      </p>

      <Section offset={offset} title="Results matrix" id="matrix">
        <ResultsMatrix
          caption="Outcome of each persona on each journey"
          personas={data.personas.map((p) => ({ id: p.id, name: p.name, detail: `${p.age} · ${p.device}` }))}
          journeys={data.journeys}
          cells={data.cells}
          linkPrefix={mode === 'app' ? '/app/runs/' : null}
        />
        <p className="mt-2 text-xs text-muted-foreground">Cells are tinted by the persona’s average confusion: green is calm, amber unsure, red lost.</p>
      </Section>

      <Section offset={offset} title={data.topFindings.length ? `Top ${data.topFindings.length} findings` : 'Top findings'} id="findings" className="print-break-before">
        {data.topFindings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No problems were found in this batch.</p>
        ) : (
          <ol className="grid gap-5">
            {data.topFindings.map((f, i) => (
              <li key={f.id} className="avoid-break rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-sm font-semibold text-muted-foreground tabular-nums">{i + 1}.</span>
                  <SeverityBadge severity={f.severity} />
                  <Badge>{CATEGORY_LABELS[f.category]}</Badge>
                  <SourceBadge source={f.source} />
                  {f.regressed ? <Badge tone="critical">Regressed</Badge> : null}
                </div>
                <H level={3} offset={offset} className="mt-2 font-semibold">
                  {mode === 'app' ? (
                    <Link href={`/app/findings/${f.id}`} className="hover:underline">
                      {f.title}
                    </Link>
                  ) : (
                    f.title
                  )}
                </H>
                <p className="text-xs text-muted-foreground">
                  {displayPath(f.pageUrl)} · affected {f.personasAffected.join(', ') || 'one persona'}
                </p>
                <div className={cn('mt-3 grid gap-4', f.screenshotKey && 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]')}>
                  {f.screenshotKey ? (
                    <HighlightedScreenshot
                      src={signedMediaPath(f.screenshotKey, { ttlSeconds: 24 * 3600 })}
                      alt={`Screenshot of ${displayPath(f.pageUrl)} where ${f.quotePersona ?? 'the persona'} met this problem`}
                      box={f.targetBox}
                      viewport={f.viewport}
                      tone={f.source === 'AUTOMATIC' ? 'critical' : 'primary'}
                      className="max-h-[420px] overflow-hidden"
                    />
                  ) : null}
                  <div className="grid content-start gap-3 text-sm">
                    <p className="leading-relaxed">{f.description}</p>
                    {f.quote ? (
                      <blockquote className="rounded-md border-l-4 border-primary bg-muted/60 px-3 py-2 italic">
                        “{f.quote}”<footer className="mt-1 text-xs not-italic text-muted-foreground">— {f.quotePersona}</footer>
                      </blockquote>
                    ) : null}
                    <div className="rounded-md bg-accent/50 px-3 py-2">
                      <p className="text-xs font-semibold text-accent-foreground">Suggested fix</p>
                      <p className="mt-0.5">{f.suggestedFix}</p>
                    </div>
                    {mode === 'app' && f.runId ? (
                      <Link href={`/app/runs/${f.runId}${f.stepIndex != null ? `?step=${f.stepIndex}` : ''}`} className="no-print text-xs font-medium text-primary hover:underline">
                        Open in replay
                      </Link>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section offset={offset} title="What changed since the last report" id="changes">
        {data.changes.previousReportId == null ? (
          <p className="mb-3 text-sm text-muted-foreground">This is the first report for this site, so every finding is new.</p>
        ) : null}
        <div className="grid gap-3 md:grid-cols-3">
          <ChangeList offset={offset} title="New" items={data.changes.new} empty="No new findings." mode={mode} tone="accent" />
          <ChangeList offset={offset} title="Regressed" items={data.changes.regressed} empty="Nothing came back." mode={mode} tone="critical" />
          <ChangeList offset={offset} title="Resolved" items={data.changes.resolved} empty="Nothing was resolved since the last report." mode={mode} tone="success" />
        </div>
      </Section>

      {data.timeToGoal.length || data.dropOffs.length ? (
        <Section offset={offset} title="Time to goal and drop-off points" id="timing">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="avoid-break rounded-lg border bg-card p-4">
              <H level={3} offset={offset} className="mb-2 text-sm font-semibold">Median time to goal</H>
              {data.timeToGoal.length ? (
                <ul className="grid gap-1 text-sm">
                  {data.timeToGoal.map((t) => (
                    <li key={t.journeyId} className="flex justify-between gap-3">
                      <span>{t.journeyName}</span>
                      <span className="tabular-nums">{formatDuration(t.medianMs)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No journey was completed.</p>
              )}
            </div>
            <div className="avoid-break rounded-lg border bg-card p-4">
              <H level={3} offset={offset} className="mb-2 text-sm font-semibold">Where personas gave up</H>
              {data.dropOffs.length ? (
                <ul className="grid gap-1 text-sm">
                  {data.dropOffs.slice(0, 8).map((d) => (
                    <li key={d.path} className="flex justify-between gap-3">
                      <span className="truncate">{d.path}</span>
                      <span className="tabular-nums">{d.count}×</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No persona abandoned a journey.</p>
              )}
            </div>
          </div>
        </Section>
      ) : null}

      <Section offset={offset} title="Appendix" id="appendix" className="print-break-before">
        <div className="grid gap-4 text-sm">
          <div>
            <H level={3} offset={offset} className="mb-2 font-semibold">Personas</H>
            <ul className="grid gap-2 sm:grid-cols-2">
              {data.personas.map((p) => (
                <li key={p.id} className="avoid-break rounded-md border p-3">
                  <p className="font-medium">
                    {p.name}, {p.age}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {p.device} · {p.inputMode}
                  </p>
                  <p className="mt-1 text-xs">{p.summary}</p>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <H level={3} offset={offset} className="mb-2 font-semibold">Journeys</H>
            <ul className="grid gap-1">
              {data.journeys.map((j) => (
                <li key={j.id}>
                  <span className="font-medium">{j.name}:</span> {j.goal}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <H level={3} offset={offset} className="mb-2 font-semibold">Runs</H>
            <p className="text-xs text-muted-foreground">
              {data.counts.runs} runs: {data.counts.completed} completed, {data.counts.abandoned} abandoned, {data.counts.blocked} blocked, {data.counts.errored} errors,{' '}
              {data.counts.canceled} canceled. Batch started {formatDateTime(data.batch.createdAt)}
              {data.batch.finishedAt ? `, finished ${formatDateTime(data.batch.finishedAt)}` : ''}.
            </p>
            <ul className="mt-2 grid gap-1 text-xs">
              {data.cells
                .filter((c) => c.status !== 'COMPLETED' && c.outcomeReason)
                .slice(0, 20)
                .map((c) => (
                  <li key={c.runId}>
                    <span className="font-medium">{personaById.get(c.personaId)?.name}</span> on {data.journeys.find((j) => j.id === c.journeyId)?.name}: {c.outcomeReason}
                  </li>
                ))}
            </ul>
          </div>
          <div>
            <H level={3} offset={offset} className="mb-2 font-semibold">Pages visited ({data.pagesVisited.length})</H>
            <ul className="columns-1 gap-6 text-xs text-muted-foreground sm:columns-2">
              {data.pagesVisited.slice(0, 80).map((p) => (
                <li key={p} className="break-all">
                  {displayPath(p)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {branding.whiteLabel ? null : (
        <footer className="mt-10 border-t pt-4 text-center text-xs text-muted-foreground">
          Generated by FrictionLens: AI mystery shoppers that show where real customers get stuck. Findings marked “AI-generated” come from AI personas; check them against the replays.
        </footer>
      )}
    </article>
  );
}

export function reportTitle(report: Pick<Report, 'createdAt'>, data: Pick<ReportData, 'site'>): string {
  return `${data.site.name} report, ${report.createdAt.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}`;
}
