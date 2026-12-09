// Stripe subscription sync without the Stripe API: plan changes, usage resets at each billing
// period, downgrades that switch off schedules, cancellation, and webhook signature checks.
import { resetEnv } from '@fl/shared/server';
import Stripe from 'stripe';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/index';
import { constructStripeEvent, handleStripeEvent, syncSubscription } from '../src/services/billing';
import { createTenant, hasTestDb, uid } from './fixtures';

const PRICES = {
  STRIPE_PRICE_STARTER_MONTHLY: 'price_test_starter_m',
  STRIPE_PRICE_GROWTH_MONTHLY: 'price_test_growth_m',
  STRIPE_PRICE_GROWTH_ANNUAL: 'price_test_growth_y',
};
const WEBHOOK_SECRET = 'whsec_test_only';

function subscription(opts: { id?: string; customer: string; orgId: string; price: string; status?: Stripe.Subscription.Status; periodStart: Date }): Stripe.Subscription {
  return {
    id: opts.id ?? `sub_${uid()}`,
    object: 'subscription',
    customer: opts.customer,
    status: opts.status ?? 'active',
    metadata: { organizationId: opts.orgId },
    items: { object: 'list', data: [{ price: { id: opts.price }, current_period_start: Math.floor(opts.periodStart.getTime() / 1000) }] },
  } as unknown as Stripe.Subscription;
}

describe.skipIf(!hasTestDb())('billing', () => {
  const saved: Record<string, string | undefined> = {};
  beforeAll(() => {
    for (const [k, v] of Object.entries({ ...PRICES, STRIPE_SECRET_KEY: 'sk_test_dummy_for_tests', STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET })) {
      saved[k] = process.env[k];
      process.env[k] = v;
    }
    resetEnv();
  });
  afterAll(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetEnv();
  });

  it('upgrades the plan, resets usage for the new period, and raises the run limit', async () => {
    const t = await createTenant();
    await prisma.organization.update({ where: { id: t.org.id }, data: { runsUsedThisPeriod: 8 } });
    const start = new Date('2026-12-01T00:00:00Z');
    const customer = `cus_${uid()}`;
    const sub = subscription({ customer, orgId: t.org.id, price: PRICES.STRIPE_PRICE_GROWTH_MONTHLY, periodStart: start });
    const org = await syncSubscription(sub, { newSubscription: true });
    expect(org).toMatchObject({
      plan: 'GROWTH',
      billingStatus: 'ACTIVE',
      billingInterval: 'MONTHLY',
      stripeSubscriptionId: sub.id,
      stripeCustomerId: customer,
      runsUsedThisPeriod: 0,
    });
    expect(org!.periodResetsAt.toISOString()).toBe('2027-01-01T00:00:00.000Z');

    // A mid-period update (same period start) keeps the usage counter.
    await prisma.organization.update({ where: { id: t.org.id }, data: { runsUsedThisPeriod: 40 } });
    expect((await syncSubscription({ ...sub, status: 'active' } as Stripe.Subscription))!.runsUsedThisPeriod).toBe(40);

    // The renewal one month later resets it.
    const renewed = await syncSubscription(subscription({ id: sub.id, customer, orgId: t.org.id, price: PRICES.STRIPE_PRICE_GROWTH_MONTHLY, periodStart: new Date('2027-01-01T00:00:00Z') }));
    expect(renewed).toMatchObject({ runsUsedThisPeriod: 0 });
    expect(renewed!.periodResetsAt.toISOString()).toBe('2027-02-01T00:00:00.000Z');
  });

  it('switches off schedules the lower plan does not include', async () => {
    const t = await createTenant({ plan: 'GROWTH' });
    const customer = `cus_${uid()}`;
    const sub = subscription({ customer, orgId: t.org.id, price: PRICES.STRIPE_PRICE_GROWTH_MONTHLY, periodStart: new Date() });
    await syncSubscription(sub, { newSubscription: true });
    const daily = await prisma.schedule.create({ data: { organizationId: t.org.id, siteId: t.site.id, name: 'Daily', cron: '0 3 * * *' } });
    const weekly = await prisma.schedule.create({ data: { organizationId: t.org.id, siteId: t.site.id, name: 'Weekly', cron: '0 3 * * 1' } });

    await syncSubscription({ ...sub, items: subscription({ customer, orgId: t.org.id, price: PRICES.STRIPE_PRICE_STARTER_MONTHLY, periodStart: new Date() }).items } as Stripe.Subscription);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: t.org.id } })).plan).toBe('STARTER');
    expect((await prisma.schedule.findUniqueOrThrow({ where: { id: daily.id } })).enabled).toBe(false);
    expect((await prisma.schedule.findUniqueOrThrow({ where: { id: weekly.id } })).enabled).toBe(true);
  });

  it('marks failed payments past due and drops to Free when the subscription ends', async () => {
    const t = await createTenant();
    const customer = `cus_${uid()}`;
    const sub = subscription({ customer, orgId: t.org.id, price: PRICES.STRIPE_PRICE_GROWTH_ANNUAL, periodStart: new Date() });
    await syncSubscription(sub, { newSubscription: true });
    expect(await syncSubscription({ ...sub, status: 'past_due' } as Stripe.Subscription)).toMatchObject({ plan: 'GROWTH', billingStatus: 'PAST_DUE', billingInterval: 'ANNUAL' });

    const event = { id: `evt_${uid()}`, type: 'customer.subscription.deleted', data: { object: sub } } as unknown as Stripe.Event;
    expect(await handleStripeEvent(event)).toBe('handled');
    expect(await prisma.organization.findUniqueOrThrow({ where: { id: t.org.id } })).toMatchObject({
      plan: 'FREE',
      billingStatus: 'CANCELED',
      stripeSubscriptionId: null,
    });
  });

  it('ignores subscriptions for unknown customers and unknown event types', async () => {
    expect(await syncSubscription(subscription({ customer: `cus_${uid()}`, orgId: 'missing', price: PRICES.STRIPE_PRICE_GROWTH_MONTHLY, periodStart: new Date() }))).toBeNull();
    expect(await handleStripeEvent({ id: 'evt_x', type: 'charge.refunded', data: { object: {} } } as unknown as Stripe.Event)).toBe('ignored');
  });

  it('accepts only correctly signed webhook payloads', () => {
    const payload = JSON.stringify({ id: 'evt_sig', object: 'event', type: 'invoice.paid', data: { object: {} } });
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    expect(constructStripeEvent(payload, header).id).toBe('evt_sig');
    expect(() => constructStripeEvent(payload.replace('evt_sig', 'evt_forged'), header)).toThrow();
    expect(() => constructStripeEvent(payload, Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_wrong' }))).toThrow();
    expect(() => constructStripeEvent(payload, null)).toThrow(/Stripe-Signature/);
  });
});
