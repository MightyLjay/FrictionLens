import { Check } from 'lucide-react';
import type { Metadata } from 'next';
import { hasRole, prisma } from '@fl/db';
import { billingConfigured, configuredPrices, currentUsage, hasLiveSubscription, seatUsage } from '@fl/db/services';
import { formatDate, formatRelative, PLAN_LIMITS, pluralize } from '@fl/shared';
import { SubmitButton } from '@/components/client';
import { Notice, Stat } from '@/components/common';
import { ActionForm } from '@/components/settings/action-form';
import { AdminOnlyNote } from '@/components/settings/upgrade-notice';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { PLAN_ORDER, planFeatures } from '@/lib/plans';
import { requireTenant } from '@/lib/session';
import { cn } from '@/lib/utils';
import { checkoutAction, portalAction } from '../actions';

export const metadata: Metadata = { title: 'Billing' };

const STATUS_LABELS = { NONE: 'No subscription', ACTIVE: 'Active', TRIALING: 'Trial', PAST_DUE: 'Payment failed', CANCELED: 'Canceled' } as const;
const ORDER = PLAN_ORDER;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const { ctx } = await requireTenant();
  const sp = await searchParams;
  const admin = hasRole(ctx, 'ADMIN');
  const [{ org, usage }, siteCount, seats] = await Promise.all([
    currentUsage(ctx.organizationId),
    prisma.site.count({ where: { organizationId: ctx.organizationId } }),
    seatUsage(ctx.organizationId),
  ]);
  const limits = PLAN_LIMITS[org.plan];
  const configured = billingConfigured();
  const prices = configured ? configuredPrices() : null;
  const live = hasLiveSubscription(org);
  const canManage = configured && admin && !!org.stripeCustomerId;

  return (
    <div className="grid gap-6">
      {sp.checkout === 'success' ? (
        <Notice tone="success" title="Thanks! Your payment went through.">
          Your plan changes as soon as Stripe confirms the subscription, usually within a few seconds. Refresh this page if it has not changed yet.
        </Notice>
      ) : sp.checkout === 'canceled' ? (
        <Notice tone="info" title="Checkout canceled. Nothing was charged." />
      ) : null}
      {!configured ? (
        <Notice tone="warning" title="Billing is not configured on this server.">
          Set <code className="rounded bg-muted px-1">STRIPE_SECRET_KEY</code>, <code className="rounded bg-muted px-1">STRIPE_WEBHOOK_SECRET</code> and the six{' '}
          <code className="rounded bg-muted px-1">STRIPE_PRICE_*</code> variables (<code className="rounded bg-muted px-1">pnpm db:seed</code> creates test-mode prices and
          prints their ids). Until then, plans and usage still work but nobody can upgrade.
        </Notice>
      ) : null}
      {org.billingStatus === 'PAST_DUE' ? (
        <Notice
          tone="danger"
          title="Your last payment did not go through."
          action={
            canManage ? (
              <ActionForm action={portalAction} inline>
                <SubmitButton size="sm">Update payment method</SubmitButton>
              </ActionForm>
            ) : undefined
          }
        >
          Stripe will retry the card. Update your payment method to keep scheduled tests running.
        </Notice>
      ) : null}

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>
              {limits.name} plan{' '}
              <Badge tone={org.billingStatus === 'PAST_DUE' ? 'danger' : live ? 'success' : 'neutral'} className="ml-1 align-middle">
                {STATUS_LABELS[org.billingStatus]}
              </Badge>
            </CardTitle>
            <CardDescription>
              {org.plan === 'FREE'
                ? 'Free forever. Upgrade any time; you are billed from the day you upgrade.'
                : `$${org.billingInterval === 'ANNUAL' ? `${limits.priceAnnualUsd}/year` : `${limits.priceMonthlyUsd}/month`}${org.billingInterval === 'ANNUAL' ? ' (2 months free)' : ''}.`}
            </CardDescription>
          </div>
          {canManage ? (
            <ActionForm action={portalAction} inline className="max-w-xs justify-end">
              <SubmitButton variant="outline" size="sm" pendingText="Opening…">
                Manage billing
              </SubmitButton>
            </ActionForm>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label="Runs this period"
              value={`${usage.used} / ${usage.limit}`}
              hint={`Resets ${formatRelative(org.periodResetsAt)} (${formatDate(org.periodResetsAt)})`}
            />
            <Stat label="Sites" value={`${siteCount} / ${limits.sites}`} />
            <Stat label="Seats" value={`${seats.members + seats.pending} / ${seats.seats}`} hint={seats.pending ? `${pluralize(seats.pending, 'pending invitation')}` : undefined} />
          </div>
          <div>
            <div
              role="progressbar"
              aria-label="Runs used this period"
              aria-valuemin={0}
              aria-valuemax={usage.limit}
              aria-valuenow={Math.min(usage.used, usage.limit)}
              className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn('h-full rounded-full', usage.blocked ? 'bg-destructive' : usage.warning ? 'bg-warning' : 'bg-primary')}
                style={{ width: `${Math.min(100, usage.percent)}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              One run is one persona attempting one journey. {usage.remaining} left this period.
              {usage.blocked ? ' New runs are blocked until the period resets or you upgrade.' : usage.warning ? ' You are past 80% of your runs.' : ''}
            </p>
          </div>
        </CardContent>
      </Card>

      <section aria-labelledby="plans-heading" className="grid gap-3">
        <h2 id="plans-heading" className="text-lg font-semibold">
          Plans
        </h2>
        {!admin ? <AdminOnlyNote /> : null}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {ORDER.map((planKey) => {
            const p = PLAN_LIMITS[planKey];
            const current = planKey === org.plan;
            const paid = planKey !== 'FREE';
            return (
              <Card key={planKey} className={cn('flex flex-col', current && 'border-primary ring-1 ring-primary')}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between gap-2">
                    {p.name}
                    {current ? <Badge tone="accent">Current plan</Badge> : null}
                  </CardTitle>
                  <p className="text-2xl font-semibold tabular-nums">
                    ${p.priceMonthlyUsd}
                    <span className="text-sm font-normal text-muted-foreground">/month</span>
                  </p>
                  {paid ? <p className="text-xs text-muted-foreground">or ${p.priceAnnualUsd}/year (2 months free)</p> : <p className="text-xs text-muted-foreground">No card needed</p>}
                </CardHeader>
                <CardContent className="flex-1">
                  <ul className="grid gap-1.5 text-sm">
                    {planFeatures(p).map((f) => (
                      <li key={f} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                        {f}
                      </li>
                    ))}
                  </ul>
                </CardContent>
                {admin && configured && !current ? (
                  <CardFooter className="flex-col items-stretch">
                    {live ? (
                      <ActionForm action={portalAction} inline>
                        <SubmitButton variant="outline" size="sm" className="w-full" pendingText="Opening…">
                          {paid ? `Switch to ${p.name}` : 'Cancel subscription'}
                        </SubmitButton>
                      </ActionForm>
                    ) : paid ? (
                      <div className="grid gap-2">
                        {(['MONTHLY', 'ANNUAL'] as const).map((interval) => {
                          const available = prices?.[planKey as 'STARTER' | 'GROWTH' | 'AGENCY'][interval] ?? false;
                          return (
                            <ActionForm key={interval} action={checkoutAction} inline>
                              <input type="hidden" name="plan" value={planKey} />
                              <input type="hidden" name="interval" value={interval} />
                              <SubmitButton
                                size="sm"
                                variant={interval === 'MONTHLY' ? 'default' : 'outline'}
                                className="w-full"
                                disabled={!available}
                                pendingText="Opening Stripe…"
                                title={available ? undefined : `STRIPE_PRICE_${planKey}_${interval} is not set`}
                              >
                                {interval === 'MONTHLY' ? `Upgrade monthly ($${p.priceMonthlyUsd})` : `Upgrade yearly ($${p.priceAnnualUsd})`}
                              </SubmitButton>
                            </ActionForm>
                          );
                        })}
                      </div>
                    ) : null}
                  </CardFooter>
                ) : null}
              </Card>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Payments are handled by Stripe. Plan changes and cancellations happen in the Stripe billing portal; a downgrade turns off schedules the new plan does not include.
        </p>
      </section>
    </div>
  );
}
