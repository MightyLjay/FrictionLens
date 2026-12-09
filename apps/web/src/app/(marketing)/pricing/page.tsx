import { Check, Minus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { billingConfigured } from '@fl/db/services';
import { PLAN_LIMITS, pluralize, type Plan, type PlanLimits } from '@fl/shared';
import { Notice } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { PLAN_BLURBS, PLAN_ORDER, planFeatures } from '@/lib/plans';
import { getSessionUser } from '@/lib/session';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'FrictionLens plans: Free, Starter, Growth and Agency. One run is one persona trying one journey.',
};

type Row = { label: string; value: (p: PlanLimits) => string | boolean };

const ROWS: Row[] = [
  { label: 'Sites', value: (p) => String(p.sites) },
  { label: 'Runs per month', value: (p) => String(p.runsPerMonth) },
  { label: 'Built-in personas', value: (p) => (p.builtInPersonas === Infinity ? 'All 6' : String(p.builtInPersonas)) },
  { label: 'Custom personas', value: (p) => (p.customPersonas === Infinity ? 'Unlimited' : p.customPersonas === 0 ? false : String(p.customPersonas)) },
  { label: 'Weekly schedules', value: (p) => p.scheduleCadences.includes('WEEKLY') },
  { label: 'Daily and on-deploy schedules', value: (p) => p.scheduleCadences.includes('DAILY') },
  { label: 'Seats', value: (p) => String(p.seats) },
  { label: 'Media retention', value: (p) => `${p.retentionDays} days` },
  { label: 'Share links and PDF reports', value: (p) => p.pdfReports },
  { label: 'Reports without a watermark', value: (p) => !p.watermark },
  { label: 'Email alerts', value: (p) => p.emailAlerts },
  { label: 'Slack alerts', value: (p) => p.slack },
  { label: 'REST API and webhooks', value: (p) => p.api && p.webhooks },
  { label: 'GitHub Action', value: (p) => p.githubAction },
  { label: 'White-label reports', value: (p) => p.whiteLabel },
];

const FAQ = [
  {
    q: 'What counts as a run?',
    a: 'One persona trying one journey on one site. Testing 3 journeys with 4 personas uses 12 runs. Runs that are canceled before they start, or that stop on an error of ours before the first step, are given back.',
  },
  {
    q: 'What happens when I run out of runs?',
    a: 'New batches are refused until your allowance resets at the start of the next billing month, or until you upgrade. Batches that are already running finish.',
  },
  {
    q: 'Can I change plans or cancel?',
    a: 'Yes. Owners and admins manage the subscription from Settings → Billing, which opens the Stripe customer portal. If a new plan has fewer schedule options, schedules it does not include are paused.',
  },
];

function Cell({ v }: { v: string | boolean }) {
  if (v === true) return <Check className="mx-auto size-4 text-primary" aria-label="Included" />;
  if (v === false) return <Minus className="mx-auto size-4 text-muted-foreground" aria-label="Not included" />;
  return <>{v}</>;
}

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ interval?: string }> }) {
  const [{ interval: rawInterval }, user] = await Promise.all([searchParams, getSessionUser()]);
  const annual = rawInterval === 'year';
  const configured = billingConfigured();

  function cta(plan: Plan): { href: string; label: string } {
    if (!user) return { href: '/signup', label: plan === 'FREE' ? 'Start free' : `Start with ${PLAN_LIMITS[plan].name}` };
    return plan === 'FREE' ? { href: '/app', label: 'Open dashboard' } : { href: '/app/settings/billing', label: `Choose ${PLAN_LIMITS[plan].name}` };
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-6">
      <div className="grid justify-items-center gap-4 text-center">
        <h1 className="text-4xl font-semibold tracking-tight">Pricing</h1>
        <p className="max-w-xl text-muted-foreground">Start free on one site. Upgrade when you want schedules, more personas or alerts in Slack. One run is one persona trying one journey.</p>
        <nav aria-label="Billing interval" className="inline-flex rounded-lg border bg-muted p-1 text-sm">
          {[
            { href: '/pricing', label: 'Monthly', on: !annual },
            { href: '/pricing?interval=year', label: 'Annual (2 months free)', on: annual },
          ].map((t) => (
            <Link
              key={t.href}
              href={t.href}
              scroll={false}
              aria-current={t.on ? 'page' : undefined}
              className={cn('rounded-md px-3 py-1.5 font-medium', t.on ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      </div>

      {!configured ? (
        <Notice tone="info" title="Paid plans cannot be bought on this server yet.">
          Card payments are not set up here. The Free plan works in full, and the prices below are the ones that apply once billing is turned on.
        </Notice>
      ) : null}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLAN_ORDER.map((key) => {
          const p = PLAN_LIMITS[key];
          const price = annual ? p.priceAnnualUsd : p.priceMonthlyUsd;
          const link = cta(key);
          return (
            <li key={key}>
              <Card className={cn('flex h-full flex-col', key === 'GROWTH' && 'border-primary')}>
                <CardHeader>
                  <CardTitle as="h2" className="flex flex-wrap items-center gap-2">
                    {p.name}
                    {key === 'GROWTH' ? <Badge tone="accent">Most teams</Badge> : null}
                  </CardTitle>
                  <CardDescription>{PLAN_BLURBS[key]}</CardDescription>
                  <p className="mt-2 text-3xl font-semibold tabular-nums">
                    ${price}
                    <span className="text-sm font-normal text-muted-foreground"> / {annual ? 'year' : 'month'}</span>
                  </p>
                  {annual && p.priceMonthlyUsd > 0 ? (
                    <p className="text-xs text-muted-foreground">Instead of ${p.priceMonthlyUsd * 12} paid monthly</p>
                  ) : null}
                </CardHeader>
                <CardContent className="flex-1">
                  <ul className="grid gap-1.5 text-sm">
                    {planFeatures(p).map((f) => (
                      <li key={f} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        {f}
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter>
                  <Button asChild className="w-full" variant={key === 'GROWTH' ? 'default' : 'outline'}>
                    <Link href={link.href}>{link.label}</Link>
                  </Button>
                </CardFooter>
              </Card>
            </li>
          );
        })}
      </ul>

      <section aria-labelledby="compare" className="grid gap-4">
        <h2 id="compare" className="text-2xl font-semibold tracking-tight">
          Compare plans
        </h2>
        <Table scrollLabel="Plan comparison">
          <caption className="sr-only">Features included in each plan</caption>
          <THead>
            <TR>
              <TH scope="col">Feature</TH>
              {PLAN_ORDER.map((key) => (
                <TH key={key} scope="col" className="text-center">
                  {PLAN_LIMITS[key].name}
                </TH>
              ))}
            </TR>
          </THead>
          <TBody>
            {ROWS.map((r) => (
              <TR key={r.label}>
                <TH scope="row" className="font-normal">
                  {r.label}
                </TH>
                {PLAN_ORDER.map((key) => (
                  <TD key={key} className="text-center tabular-nums">
                    <Cell v={r.value(PLAN_LIMITS[key])} />
                  </TD>
                ))}
              </TR>
            ))}
          </TBody>
        </Table>
        <p className="text-xs text-muted-foreground">
          Free includes {pluralize(PLAN_LIMITS.FREE.builtInPersonas, 'built-in persona')}: Jordan, Margaret, Priya and Sam.
        </p>
      </section>

      <section aria-labelledby="pricing-faq" className="mx-auto grid w-full max-w-3xl gap-4">
        <h2 id="pricing-faq" className="text-2xl font-semibold tracking-tight">
          About runs and billing
        </h2>
        <div className="divide-y rounded-xl border bg-card">
          {FAQ.map((f) => (
            <details key={f.q} className="p-4">
              <summary className="cursor-pointer font-medium">{f.q}</summary>
              <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
