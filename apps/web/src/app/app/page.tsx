import { ArrowDownRight, ArrowRight, ArrowUpRight, Globe, Plus, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma, scoped } from '@fl/db';
import { PLAN_LIMITS, formatRelative, healthBand } from '@fl/shared';
import { demoMode } from '@fl/shared/server';
import { EmptyState, PageHeader } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { requireTenant } from '@/lib/session';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Sites' };

export default async function AppHomePage() {
  const { ctx, org } = await requireTenant();
  const sites = await prisma.site.findMany({ where: scoped(ctx), orderBy: { createdAt: 'asc' } });
  const rows = await Promise.all(
    sites.map(async (site) => {
      const [reports, critical, lastRun] = await Promise.all([
        prisma.report.findMany({ where: scoped(ctx, { siteId: site.id }), orderBy: { createdAt: 'desc' }, take: 2, select: { healthScore: true } }),
        prisma.finding.count({ where: scoped(ctx, { siteId: site.id, status: 'OPEN', severity: 'CRITICAL' }) }),
        prisma.run.findFirst({ where: scoped(ctx, { siteId: site.id }), orderBy: { createdAt: 'desc' }, select: { createdAt: true, finishedAt: true } }),
      ]);
      const [latest, previous] = reports;
      const trend = latest && previous ? Math.round(latest.healthScore - previous.healthScore) : null;
      return { site, health: latest ? Math.round(latest.healthScore) : null, trend, critical, lastRunAt: lastRun?.finishedAt ?? lastRun?.createdAt ?? null };
    }),
  );
  const canAdd = sites.length < PLAN_LIMITS[org.plan].sites;

  return (
    <>
      <PageHeader
        title="Sites"
        description="Health of every site you test, from the latest finished batch."
        actions={
          canAdd ? (
            <Button asChild>
              <Link href="/app/sites/new">
                <Plus aria-hidden /> Add site
              </Link>
            </Button>
          ) : demoMode() ? null : (
            <Button asChild variant="outline">
              <Link href="/app/settings/billing">Upgrade to add more sites</Link>
            </Button>
          )
        }
      />
      {rows.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="Add your first site"
          action={
            <Button asChild>
              <Link href="/onboarding">Start the 4-step setup</Link>
            </Button>
          }
        >
          Add a URL, prove you own it, pick journeys and personas, and watch your first test run live. Trying it out? Use the bundled demo shop.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ site, health, trend, critical, lastRunAt }) => {
            const band = health == null ? null : healthBand(health);
            return (
              <li key={site.id}>
                <Card className="relative h-full transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
                  <CardContent className="grid gap-4 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-semibold">
                          <Link href={`/app/sites/${site.id}`} className="after:absolute after:inset-0 focus-visible:outline-none">
                            {site.name}
                          </Link>
                        </h2>
                        <p className="truncate text-xs text-muted-foreground">{site.baseUrl}</p>
                      </div>
                      {!site.verifiedAt ? (
                        <Badge tone="warning">
                          <ShieldAlert aria-hidden /> Not verified
                        </Badge>
                      ) : site.environment === 'STAGING' ? (
                        <Badge>Staging</Badge>
                      ) : null}
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <p className="text-xs text-muted-foreground">Health score</p>
                        <p
                          className={cn(
                            'flex items-center gap-1 text-3xl font-semibold tabular-nums',
                            band === 'good' && 'text-success',
                            band === 'poor' && 'text-sev-critical',
                          )}
                        >
                          {health ?? '—'}
                          {trend != null && trend !== 0 ? (
                            <span className={cn('inline-flex items-center text-sm font-medium', trend > 0 ? 'text-success' : 'text-sev-critical')}>
                              {trend > 0 ? <ArrowUpRight className="size-4" aria-hidden /> : <ArrowDownRight className="size-4" aria-hidden />}
                              <span className="sr-only">{trend > 0 ? 'up' : 'down'}</span>
                              {Math.abs(trend)}
                            </span>
                          ) : trend === 0 ? (
                            <span className="inline-flex items-center text-sm font-medium text-muted-foreground">
                              <ArrowRight className="size-4" aria-hidden />
                              <span className="sr-only">unchanged</span>
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="text-right text-xs text-muted-foreground">
                        <p className={cn(critical > 0 && 'font-medium text-sev-critical')}>
                          {critical} open critical finding{critical === 1 ? '' : 's'}
                        </p>
                        <p>Last run {lastRunAt ? formatRelative(lastRunAt) : 'never'}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
