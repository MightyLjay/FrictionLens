// Stripe billing (section 11): Checkout for upgrades, the Customer Portal for changes and
// cancellation, and the webhook events that keep the organization's plan in sync. Without
// STRIPE_SECRET_KEY every entry point throws UnavailableError, which the UI shows as
// "Billing is not configured".
import { emailElements, sendEmail } from '@fl/emails';
import { cadenceForSchedule, canUseScheduleCadence, CheckoutInputSchema, getPlanLimits, nextPeriodStart, type Plan } from '@fl/shared';
import { appUrl, createLogger, env, planForStripePrice, stripePriceId } from '@fl/shared/server';
import Stripe from 'stripe';
import type { BillingStatus, Organization } from '../generated/prisma/client';
import { prisma } from '../index';
import { requireRole, UnavailableError, ValidationError, type TenantContext } from '../tenant';
import { audit } from './common';
import { memberEmails } from './notifications';
import { syncScheduleTimer } from './schedules';

const log = createLogger('billing');
const PLAN_RANK: Record<Plan, number> = { FREE: 0, STARTER: 1, GROWTH: 2, AGENCY: 3 };
const LIVE_STATUSES: BillingStatus[] = ['ACTIVE', 'TRIALING', 'PAST_DUE'];
const DAY_MS = 24 * 3600 * 1000;

let client: Stripe | null = null;
let clientKey: string | null = null;

export function billingConfigured(): boolean {
  return !!env().STRIPE_SECRET_KEY;
}

export function stripeClient(): Stripe {
  const key = env().STRIPE_SECRET_KEY;
  if (!key) throw new UnavailableError('Billing is not configured on this server (STRIPE_SECRET_KEY is empty).');
  if (!client || clientKey !== key) {
    client = new Stripe(key, { maxNetworkRetries: 2, appInfo: { name: 'FrictionLens' } });
    clientKey = key;
  }
  return client;
}

/** Which Checkout prices are configured, so the UI can disable the others. */
export function configuredPrices(): Record<'STARTER' | 'GROWTH' | 'AGENCY', { MONTHLY: boolean; ANNUAL: boolean }> {
  const has = (p: 'STARTER' | 'GROWTH' | 'AGENCY', i: 'MONTHLY' | 'ANNUAL') => !!stripePriceId(p, i);
  return {
    STARTER: { MONTHLY: has('STARTER', 'MONTHLY'), ANNUAL: has('STARTER', 'ANNUAL') },
    GROWTH: { MONTHLY: has('GROWTH', 'MONTHLY'), ANNUAL: has('GROWTH', 'ANNUAL') },
    AGENCY: { MONTHLY: has('AGENCY', 'MONTHLY'), ANNUAL: has('AGENCY', 'ANNUAL') },
  };
}

export function hasLiveSubscription(org: Pick<Organization, 'stripeSubscriptionId' | 'billingStatus'>): boolean {
  return !!org.stripeSubscriptionId && LIVE_STATUSES.includes(org.billingStatus);
}

async function ensureCustomer(stripe: Stripe, org: Organization, email: string | null): Promise<string> {
  if (org.stripeCustomerId) return org.stripeCustomerId;
  const customer = await stripe.customers.create({
    name: org.name,
    ...(email ? { email } : {}),
    metadata: { organizationId: org.id },
  });
  const claimed = await prisma.organization.updateMany({ where: { id: org.id, stripeCustomerId: null }, data: { stripeCustomerId: customer.id } });
  if (claimed.count) return customer.id;
  // Another request created one first; use theirs and drop ours.
  await stripe.customers.del(customer.id).catch(() => undefined);
  return (await prisma.organization.findUniqueOrThrow({ where: { id: org.id } })).stripeCustomerId!;
}

/** Starts Stripe Checkout for a paid plan. Returns the URL to send the browser to. */
export async function createCheckoutSession(ctx: TenantContext, raw: unknown, opts: { email: string | null }): Promise<string> {
  requireRole(ctx, 'ADMIN');
  const input = CheckoutInputSchema.parse(raw);
  const stripe = stripeClient();
  const price = stripePriceId(input.plan, input.interval);
  if (!price) {
    throw new UnavailableError(
      `The ${getPlanLimits(input.plan).name} ${input.interval.toLowerCase()} price is not configured. Set STRIPE_PRICE_${input.plan}_${input.interval} (pnpm db:seed prints the test-mode ids).`,
    );
  }
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
  if (hasLiveSubscription(org)) {
    throw new ValidationError('This organization already has a subscription. Use "Manage billing" to change or cancel it.');
  }
  const customer = await ensureCustomer(stripe, org, opts.email);
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    client_reference_id: org.id,
    line_items: [{ price, quantity: 1 }],
    allow_promotion_codes: true,
    success_url: appUrl('/app/settings/billing?checkout=success'),
    cancel_url: appUrl('/app/settings/billing?checkout=canceled'),
    metadata: { organizationId: org.id, plan: input.plan, interval: input.interval },
    subscription_data: { metadata: { organizationId: org.id } },
  });
  if (!session.url) throw new Error('Stripe did not return a Checkout URL.');
  await audit(prisma, {
    organizationId: org.id,
    userId: ctx.userId,
    action: 'billing.checkout_started',
    targetType: 'Organization',
    targetId: org.id,
    metadata: { plan: input.plan, interval: input.interval },
  });
  return session.url;
}

/** Opens the Stripe Customer Portal (change plan, update card, cancel). */
export async function createPortalSession(ctx: TenantContext): Promise<string> {
  requireRole(ctx, 'ADMIN');
  const stripe = stripeClient();
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
  if (!org.stripeCustomerId) throw new ValidationError('There is no billing account yet. Pick a plan first.');
  const session = await stripe.billingPortal.sessions.create({ customer: org.stripeCustomerId, return_url: appUrl('/app/settings/billing') });
  return session.url;
}

/** Verifies the Stripe-Signature header and parses the event. */
export function constructStripeEvent(body: string, signature: string | null): Stripe.Event {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new UnavailableError('STRIPE_WEBHOOK_SECRET is not set.');
  if (!signature) throw new ValidationError('Missing Stripe-Signature header.');
  return stripeClient().webhooks.constructEvent(body, signature, secret);
}

function mapStatus(status: Stripe.Subscription.Status): BillingStatus {
  switch (status) {
    case 'active':
      return 'ACTIVE';
    case 'trialing':
      return 'TRIALING';
    case 'past_due':
    case 'unpaid':
      return 'PAST_DUE';
    case 'canceled':
    case 'incomplete_expired':
      return 'CANCELED';
    default:
      return 'NONE';
  }
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

async function orgForCustomer(customerId: string | null, metadataOrgId?: string | null): Promise<Organization | null> {
  if (metadataOrgId) {
    const org = await prisma.organization.findUnique({ where: { id: metadataOrgId } });
    if (org) return org;
  }
  if (!customerId) return null;
  return prisma.organization.findUnique({ where: { stripeCustomerId: customerId } });
}

/** Turns off schedules the new plan does not include (a downgrade must not keep daily runs going). */
export async function enforcePlanSchedules(organizationId: string, plan: Plan): Promise<number> {
  const schedules = await prisma.schedule.findMany({ where: { organizationId, enabled: true } });
  let disabled = 0;
  for (const s of schedules) {
    if (canUseScheduleCadence(plan, cadenceForSchedule(s.trigger, s.cron))) continue;
    const updated = await prisma.schedule.update({ where: { id: s.id }, data: { enabled: false } });
    await syncScheduleTimer(updated).catch((err) => log.warn({ err: (err as Error).message, scheduleId: s.id }, 'could not remove schedule timer'));
    disabled++;
  }
  return disabled;
}

/**
 * Copies a subscription's plan and status to its organization. A new subscription, or a new
 * billing period, resets the monthly run counter. Annual plans still reset runs monthly.
 */
export async function syncSubscription(sub: Stripe.Subscription, opts: { newSubscription?: boolean } = {}): Promise<Organization | null> {
  const customerId = idOf(sub.customer);
  const org = await orgForCustomer(customerId, sub.metadata?.organizationId);
  if (!org) {
    log.warn({ subscriptionId: sub.id }, 'Stripe subscription for an unknown organization');
    return null;
  }
  if (org.stripeSubscriptionId && org.stripeSubscriptionId !== sub.id && !opts.newSubscription) {
    log.info({ subscriptionId: sub.id, organizationId: org.id }, 'ignoring an event for a replaced subscription');
    return org;
  }

  const item = sub.items.data[0];
  const mapped = item ? planForStripePrice(item.price.id) : null;
  if (item && !mapped) log.warn({ priceId: item.price.id }, 'Stripe price does not match any STRIPE_PRICE_* variable; plan left unchanged');
  const status = mapStatus(sub.status);
  const live = LIVE_STATUSES.includes(status);
  const plan: Plan = live ? (mapped?.plan ?? org.plan) : status === 'CANCELED' ? 'FREE' : org.plan;

  const data: Parameters<typeof prisma.organization.update>[0]['data'] = {
    plan,
    billingStatus: status,
    billingInterval: live ? (mapped?.interval ?? org.billingInterval) : status === 'CANCELED' ? null : org.billingInterval,
    stripeSubscriptionId: status === 'CANCELED' ? null : sub.id,
    ...(customerId && !org.stripeCustomerId ? { stripeCustomerId: customerId } : {}),
  };

  let reset = false;
  if (live && item?.current_period_start) {
    const periodStart = new Date(item.current_period_start * 1000);
    // The stored reset time is one month after the current period's start; a period starting at
    // (or after) it is a renewal. A day of slack absorbs Stripe's billing-anchor rounding.
    const renewal = periodStart.getTime() >= org.periodResetsAt.getTime() - DAY_MS;
    if (opts.newSubscription || renewal) {
      data.runsUsedThisPeriod = 0;
      data.usageWarningSentAt = null;
      data.periodResetsAt = nextPeriodStart(periodStart);
      reset = true;
    }
  }

  const updated = await prisma.organization.update({ where: { id: org.id }, data });
  let disabledSchedules = 0;
  if (PLAN_RANK[plan] < PLAN_RANK[org.plan]) disabledSchedules = await enforcePlanSchedules(org.id, plan);
  if (plan !== org.plan || status !== org.billingStatus || reset) {
    await audit(prisma, {
      organizationId: org.id,
      userId: null,
      action: 'billing.subscription_updated',
      targetType: 'Organization',
      targetId: org.id,
      metadata: { from: org.plan, to: plan, status, usageReset: reset, disabledSchedules },
    });
  }
  return updated;
}

async function markCanceled(sub: Stripe.Subscription): Promise<void> {
  const org = await orgForCustomer(idOf(sub.customer), sub.metadata?.organizationId);
  if (!org) return;
  if (org.stripeSubscriptionId && org.stripeSubscriptionId !== sub.id) return;
  await prisma.organization.update({
    where: { id: org.id },
    data: { plan: 'FREE', billingStatus: 'CANCELED', billingInterval: null, stripeSubscriptionId: null },
  });
  const disabledSchedules = await enforcePlanSchedules(org.id, 'FREE');
  await audit(prisma, {
    organizationId: org.id,
    userId: null,
    action: 'billing.subscription_canceled',
    targetType: 'Organization',
    targetId: org.id,
    metadata: { from: org.plan, disabledSchedules },
  });
}

async function paymentFailed(invoice: Stripe.Invoice): Promise<void> {
  const org = await orgForCustomer(idOf(invoice.customer));
  if (!org) return;
  if (org.billingStatus !== 'PAST_DUE') {
    await prisma.organization.update({ where: { id: org.id }, data: { billingStatus: 'PAST_DUE' } });
  }
  await audit(prisma, {
    organizationId: org.id,
    userId: null,
    action: 'billing.payment_failed',
    targetType: 'Organization',
    targetId: org.id,
    metadata: { invoiceId: invoice.id ?? null, attempt: invoice.attempt_count },
  });
  await sendEmail({
    to: await memberEmails(org.id, { adminsOnly: true }),
    subject: 'Your FrictionLens payment did not go through',
    react: emailElements.paymentFailed({ organizationName: org.name, billingUrl: appUrl('/app/settings/billing') }),
  }).catch((err) => log.warn({ err: (err as Error).message, organizationId: org.id }, 'payment failed email not sent'));
}

/** Applies one verified Stripe event. Re-delivered events are harmless. */
export async function handleStripeEvent(event: Stripe.Event): Promise<'handled' | 'ignored'> {
  const stripe = stripeClient();
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const subscriptionId = idOf(session.subscription);
      const organizationId = session.client_reference_id ?? session.metadata?.organizationId ?? null;
      if (session.mode !== 'subscription' || !subscriptionId || !organizationId) return 'ignored';
      const org = await prisma.organization.findUnique({ where: { id: organizationId } });
      if (!org) return 'ignored';
      const isNew = org.stripeSubscriptionId !== subscriptionId;
      const customerId = idOf(session.customer);
      await prisma.organization.update({
        where: { id: org.id },
        data: { stripeSubscriptionId: subscriptionId, ...(customerId && !org.stripeCustomerId ? { stripeCustomerId: customerId } : {}) },
      });
      await syncSubscription(await stripe.subscriptions.retrieve(subscriptionId), { newSubscription: isNew });
      return 'handled';
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      // Events can arrive out of order, so act on the subscription as it is now.
      await syncSubscription(await stripe.subscriptions.retrieve(event.data.object.id));
      return 'handled';
    }
    case 'customer.subscription.deleted': {
      await markCanceled(event.data.object);
      return 'handled';
    }
    case 'invoice.paid': {
      const subscriptionId = idOf(event.data.object.parent?.subscription_details?.subscription);
      if (!subscriptionId) return 'ignored';
      await syncSubscription(await stripe.subscriptions.retrieve(subscriptionId));
      return 'handled';
    }
    case 'invoice.payment_failed': {
      await paymentFailed(event.data.object);
      return 'handled';
    }
    default:
      return 'ignored';
  }
}
