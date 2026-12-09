import { FileBarChart, ListChecks, Settings2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma, scoped } from '@fl/db';
import { currentUsage } from '@fl/db/services';
import { REVENUE_AT_RISK_FORMULA, formatMoney, formatPercent, formatRelative, healthBand, isRunFinished } from '@fl/shared';
import { demoMode, isDemoShopUrl, verificationInstructions } from '@fl/shared/server';
import { CategoryBadge, SeverityBadge } from '@/components/badges';
import { TrendChart } from '@/components/charts';
import { AutoRefresh } from '@/components/client';
import { EmptyState, PageHeader, Stat } from '@/components/common';
import { ResultsMatrix } from '@/components/site/results-matrix';
import { RunTestsDialog } from '@/components/site/run-tests-dialog';
import { VerificationPanel } from '@/components/site/verification-panel';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSite, latestBatch, personaOptions, siteJourneys, topOpenFindings } from '@/lib/data';
import { personaTagline, toPickPersonas } from '@/lib/personas';
import { requireTenant } from '@/lib/session';
import { cn, daysAgo } from '@/lib/utils';
import { checkVerificationAction, runTestsNowAction } from '../actions';

export const metadata: Metadata = { title: 'Site overview' };

export default async function SiteOverviewPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { ctx, org } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);

  if (!site.verifiedAt) {
    return (
      <>
        <PageHeader title={`Set up ${site.name}`} description="Verify that you own this site. Tests can only run on verified sites." />
        <VerificationPanel
          instructions={verificationInstructions(site.baseUrl, site.verificationToken)}
          verified={false}
          lastError={site.verificationError}
          isDemoShop={isDemoShopUrl(site.baseUrl)}
          check={checkVerificationAction.bind(null, site.id)}
        />
      </>
    );
  }

  const since = daysAgo(30);
  const [journeys, options, { usage }, reports, batch, top] = await Promise.all([
    siteJourneys(ctx, site.id),
    personaOptions(ctx, org.plan),
    currentUsage(org.id),
    prisma.report.findMany({ where: scoped(ctx, { siteId: site.id, createdAt: { gte: since } }), orderBy: { createdAt: 'asc' } }),
    latestBatch(ctx, site.id),
    topOpenFindings(ctx, site.id, 5),
  ]);
  const latest = reports[reports.length - 1] ?? (await prisma.report.findFirst({ where: scoped(ctx, { siteId: site.id }), orderBy: { createdAt: 'desc' } }));
  const running = batch?.runs.some((r) => !isRunFinished(r.status)) ?? false;
  const band = latest ? healthBand(latest.healthScore) : null;

  const matrixPersonas = batch ? [...new Map(batch.runs.map((r) => [r.personaId, r.persona])).values()] : [];
  const matrixJourneys = batch ? [...new Map(batch.runs.map((r) => [r.journeyId, r.journey])).values()] : [];

  return (
    <>
      <AutoRefresh active={running} />
      <PageHeader
        title={site.name}
        description={latest ? `Scores from the batch finished ${formatRelative(latest.createdAt)}.` : 'No finished batch yet. Run your first tests.'}
        actions={
          <>
            {latest ? (
              <Button asChild variant="outline">
                <Link href={`/app/reports/${latest.id}`}>
                  <FileBarChart aria-hidden /> Latest report
                </Link>
              </Button>
            ) : null}
            <RunTestsDialog
              journeys={journeys.map((j) => ({ id: j.id, name: j.name, goal: j.goal }))}
              personas={toPickPersonas(options)}
              remainingRuns={usage.remaining}
              action={runTestsNowAction.bind(null, site.id)}
              disabledReason={usage.blocked ? (demoMode() ? 'This sandbox has used its runs. Sign out and start a new demo to run more.' : 'You have used all runs in this period. Upgrade to run more.') : journeys.length === 0 ? 'Add a journey first.' : null}
            />
          </>
        }
      />

      <section aria-label="Scores" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Health score"
          value={<span className={cn(band === 'good' && 'text-success', band === 'poor' && 'text-sev-critical')}>{latest ? Math.round(latest.healthScore) : '—'}</span>}
          hint="0–100, higher is better. Success rate and open findings."
        />
        <Stat label="Journey success rate" value={latest ? formatPercent(latest.journeySuccessRate) : '—'} hint="Completed ÷ (completed + abandoned + blocked)" />
        <Stat label="Friction score" value={latest ? Math.round(latest.frictionScore) : '—'} hint="Average step confusion × 10. Higher is worse." />
        <Stat
          label="Revenue at risk (rough estimate)"
          value={latest?.estimatedMonthlyRevenueAtRisk != null ? `${formatMoney(latest.estimatedMonthlyRevenueAtRisk, site.currency)}/mo` : '—'}
          hint={
            latest?.estimatedMonthlyRevenueAtRisk != null ? (
              REVENUE_AT_RISK_FORMULA
            ) : (
              <Link href={`/app/sites/${site.id}/settings`} className="underline">
                Add visitors, conversion rate and order value
              </Link>
            )
          }
        />
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Results matrix</CardTitle>
            <CardDescription>
              {batch ? `Latest batch, started ${formatRelative(batch.createdAt)}${running ? ' — updating live' : ''}.` : 'Personas as rows, journeys as columns.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {batch ? (
              <ResultsMatrix
                caption="Outcome of each persona on each journey"
                personas={matrixPersonas.map((p) => ({ id: p.id, name: p.name, detail: personaTagline(p) }))}
                journeys={matrixJourneys.map((j) => ({ id: j.id, name: j.name }))}
                cells={batch.runs.map((r) => ({ personaId: r.personaId, journeyId: r.journeyId, runId: r.id, status: r.status, avgConfusion: r.avgConfusion }))}
              />
            ) : (
              <EmptyState icon={ListChecks} title="No runs yet">
                Press “Run tests now” to send personas through your journeys.
              </EmptyState>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Top findings</CardTitle>
            <CardDescription>Open issues ranked by severity and personas affected.</CardDescription>
          </CardHeader>
          <CardContent>
            {top.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open findings. {batch ? 'Nice work.' : ''}</p>
            ) : (
              <ol className="grid gap-3">
                {top.map((f) => (
                  <li key={f.id} className="rounded-md border p-3">
                    <div className="mb-1 flex flex-wrap items-center gap-1">
                      <SeverityBadge severity={f.severity} />
                      <CategoryBadge category={f.category} />
                    </div>
                    <Link href={`/app/findings/${f.id}`} className="text-sm font-medium hover:underline">
                      {f.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {f.personasAffected.length} persona{f.personasAffected.length === 1 ? '' : 's'} · seen {f.occurrences}×
                    </p>
                  </li>
                ))}
              </ol>
            )}
            <Button asChild variant="link" className="mt-2 px-0">
              <Link href={`/app/sites/${site.id}/findings`}>All findings</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>30-day trend</CardTitle>
          <CardDescription>One point per finished batch.</CardDescription>
        </CardHeader>
        <CardContent>
          {reports.length >= 1 ? (
            <TrendChart
              points={reports.map((r) => ({
                label: r.createdAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                health: Math.round(r.healthScore),
                success: Math.round(r.journeySuccessRate * 100),
                friction: Math.round(r.frictionScore),
              }))}
            />
          ) : (
            <p className="text-sm text-muted-foreground">The trend appears after your first finished batch.</p>
          )}
        </CardContent>
      </Card>

      {journeys.length === 0 ? (
        <Card className="mt-6">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
            <p className="text-sm">This site has no journeys yet.</p>
            <Button asChild variant="outline">
              <Link href={`/app/sites/${site.id}/journeys`}>
                <Settings2 aria-hidden /> Add journeys
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
