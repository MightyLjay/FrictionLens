// Internal admin page (section 11): real cost per run so pricing can be tuned. Only for
// addresses in ADMIN_EMAILS; everyone else gets a 404.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@fl/db';
import { formatDuration, formatNumber, formatRelative, formatUsd, PLAN_FAQ_COST_PER_RUN_USD, PLAN_LIMITS, PLANS, type Plan } from '@fl/shared';
import { isAdminEmail } from '@fl/shared/server';
import { Logo, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { requireUser } from '@/lib/session';
import { daysAgo } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin', robots: { index: false } };

const WINDOW_DAYS = 30;
const BILLABLE = ['COMPLETED', 'ABANDONED', 'BLOCKED', 'ERROR'];

interface CostRow {
  runs: number;
  avg: number;
  p50: number;
  p90: number;
  total: number;
  steps: number;
  duration: number;
  tokensIn: number;
  tokensOut: number;
}

export default async function AdminPage() {
  const user = await requireUser('/admin');
  if (!isAdminEmail(user.email)) notFound();
  const since = daysAgo(WINDOW_DAYS);

  const [overallRows, perPlan, orgsByPlan, topOrgs, statusCounts, heartbeats, pdfs] = await Promise.all([
    prisma.$queryRaw<CostRow[]>`
      SELECT count(*)::int AS runs,
             coalesce(avg("costUsd"), 0)::float AS avg,
             coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY "costUsd"), 0)::float AS p50,
             coalesce(percentile_cont(0.9) WITHIN GROUP (ORDER BY "costUsd"), 0)::float AS p90,
             coalesce(sum("costUsd"), 0)::float AS total,
             coalesce(avg("stepsCount"), 0)::float AS steps,
             coalesce(avg("durationMs"), 0)::float AS duration,
             coalesce(avg("tokensIn"), 0)::float AS "tokensIn",
             coalesce(avg("tokensOut"), 0)::float AS "tokensOut"
      FROM "Run"
      WHERE "finishedAt" >= ${since} AND "status"::text = ANY(${BILLABLE}) AND "stepsCount" > 0`,
    prisma.$queryRaw<{ plan: Plan; runs: number; avg: number; total: number }[]>`
      SELECT o."plan"::text AS plan, count(*)::int AS runs, coalesce(avg(r."costUsd"), 0)::float AS avg, coalesce(sum(r."costUsd"), 0)::float AS total
      FROM "Run" r JOIN "Organization" o ON o."id" = r."organizationId"
      WHERE r."finishedAt" >= ${since} AND r."status"::text = ANY(${BILLABLE}) AND r."stepsCount" > 0
      GROUP BY o."plan"`,
    prisma.organization.groupBy({ by: ['plan'], _count: { _all: true } }),
    prisma.$queryRaw<{ id: string; name: string; plan: Plan; runs: number; total: number }[]>`
      SELECT o."id", o."name", o."plan"::text AS plan, count(*)::int AS runs, coalesce(sum(r."costUsd"), 0)::float AS total
      FROM "Run" r JOIN "Organization" o ON o."id" = r."organizationId"
      WHERE r."finishedAt" >= ${since}
      GROUP BY o."id", o."name", o."plan"
      ORDER BY total DESC
      LIMIT 10`,
    prisma.run.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.workerHeartbeat.findMany({ orderBy: { lastSeenAt: 'desc' }, take: 10 }),
    prisma.usageEvent.aggregate({ where: { kind: 'PDF', createdAt: { gte: since } }, _count: { _all: true } }),
  ]);
  const overall = overallRows[0] ?? { runs: 0, avg: 0, p50: 0, p90: 0, total: 0, steps: 0, duration: 0, tokensIn: 0, tokensOut: 0 };
  const orgCount = Object.fromEntries(orgsByPlan.map((r) => [r.plan, r._count._all])) as Partial<Record<Plan, number>>;
  const planRuns = Object.fromEntries(perPlan.map((r) => [r.plan, r])) as Partial<Record<Plan, (typeof perPlan)[number]>>;
  const statuses = Object.fromEntries(statusCounts.map((s) => [s.status, s._count._all]));
  const avgCost = overall.runs ? overall.avg : null;

  return (
    <div className="min-h-dvh">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <span className="flex items-center gap-3">
            <Logo />
            <Badge tone="warning">Admin</Badge>
          </span>
          <Link href="/app" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            Back to the dashboard
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Run economics</h1>
          <p className="text-sm text-muted-foreground">
            Last {WINDOW_DAYS} days, runs that reached at least one step. Plan limits assume about {formatUsd(PLAN_FAQ_COST_PER_RUN_USD)} per run and a gross margin of at
            least 70%.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Average cost per run"
            value={avgCost === null ? '—' : formatUsd(avgCost, { precise: true })}
            hint={avgCost === null ? 'No finished runs yet' : avgCost > PLAN_FAQ_COST_PER_RUN_USD ? 'Above the pricing assumption' : 'Within the pricing assumption'}
          />
          <Stat label="Median / 90th percentile" value={`${formatUsd(overall.p50, { precise: true })} / ${formatUsd(overall.p90, { precise: true })}`} />
          <Stat label="AI spend" value={formatUsd(overall.total, { precise: true })} hint={`${formatNumber(overall.runs)} runs`} />
          <Stat
            label="Average run"
            value={`${overall.steps.toFixed(1)} steps`}
            hint={`${formatDuration(overall.duration)} · ${formatNumber(Math.round(overall.tokensIn))} in / ${formatNumber(Math.round(overall.tokensOut))} out tokens`}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Margin by plan</CardTitle>
            <CardDescription>Revenue per run assumes a customer uses every run in the plan; real margins are higher when they do not.</CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            <Table>
              <THead>
                <TR>
                  <TH>Plan</TH>
                  <TH>Organizations</TH>
                  <TH>Runs ({WINDOW_DAYS} d)</TH>
                  <TH>Avg cost / run</TH>
                  <TH>Revenue / run at full use</TH>
                  <TH>Gross margin at full use</TH>
                </TR>
              </THead>
              <TBody>
                {PLANS.map((plan) => {
                  const limits = PLAN_LIMITS[plan];
                  const row = planRuns[plan];
                  const cost = row?.runs ? row.avg : avgCost;
                  const revenue = limits.priceMonthlyUsd > 0 ? limits.priceMonthlyUsd / limits.runsPerMonth : 0;
                  const margin = revenue > 0 && cost !== null ? (revenue - cost) / revenue : null;
                  return (
                    <TR key={plan}>
                      <TD className="font-medium">{limits.name}</TD>
                      <TD className="tabular-nums">{orgCount[plan] ?? 0}</TD>
                      <TD className="tabular-nums">{formatNumber(row?.runs ?? 0)}</TD>
                      <TD className="tabular-nums">{cost === null ? '—' : formatUsd(cost, { precise: true })}</TD>
                      <TD className="tabular-nums">{revenue ? formatUsd(revenue, { precise: true }) : 'Free'}</TD>
                      <TD>
                        {margin === null ? (
                          <span className="text-muted-foreground">{revenue ? '—' : 'Acquisition cost'}</span>
                        ) : (
                          <Badge tone={margin >= 0.7 ? 'success' : margin >= 0.5 ? 'warning' : 'danger'}>{Math.round(margin * 100)}%</Badge>
                        )}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Biggest spenders ({WINDOW_DAYS} d)</CardTitle>
            </CardHeader>
            <CardContent className="px-0 pb-2">
              {topOrgs.length ? (
                <Table>
                  <THead>
                    <TR>
                      <TH>Organization</TH>
                      <TH>Plan</TH>
                      <TH>Runs</TH>
                      <TH>AI cost</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {topOrgs.map((o) => (
                      <TR key={o.id}>
                        <TD className="max-w-48 truncate font-medium">{o.name}</TD>
                        <TD>{PLAN_LIMITS[o.plan].name}</TD>
                        <TD className="tabular-nums">{o.runs}</TD>
                        <TD className="tabular-nums">{formatUsd(o.total, { precise: true })}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              ) : (
                <p className="px-5 text-sm text-muted-foreground">No runs yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Runs created ({WINDOW_DAYS} d)</CardTitle>
              <CardDescription>{formatNumber(pdfs._count._all)} PDFs rendered.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                {Object.entries(statuses).length ? (
                  Object.entries(statuses).map(([status, count]) => (
                    <div key={status}>
                      <dt className="text-xs text-muted-foreground">{status.charAt(0) + status.slice(1).toLowerCase()}</dt>
                      <dd className="font-semibold tabular-nums">{formatNumber(count)}</dd>
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground">No runs yet.</p>
                )}
              </dl>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Workers</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            {heartbeats.length ? (
              <Table>
                <THead>
                  <TR>
                    <TH>Host</TH>
                    <TH>Version</TH>
                    <TH>AI</TH>
                    <TH>Browser</TH>
                    <TH>Last seen</TH>
                  </TR>
                </THead>
                <TBody>
                  {heartbeats.map((h) => (
                    <TR key={h.id}>
                      <TD className="font-mono text-xs">{h.hostname}</TD>
                      <TD>{h.version}</TD>
                      <TD>
                        <Badge tone={h.llmConfigured ? 'success' : 'danger'}>
                          {h.llmProvider} {h.llmConfigured ? 'ready' : 'not configured'}
                        </Badge>
                      </TD>
                      <TD>
                        <Badge tone={h.browserReady ? 'success' : 'danger'}>{h.browserReady ? 'ready' : 'missing'}</Badge>
                      </TD>
                      <TD className="whitespace-nowrap text-muted-foreground">{formatRelative(h.lastSeenAt)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            ) : (
              <p className="px-5 text-sm text-muted-foreground">No worker has reported in.</p>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
