import { describe, expect, it } from 'vitest';
import {
  PLAN_LIMITS,
  cadenceForSchedule,
  canCreateCustomPersona,
  canQueueRuns,
  canUsePersona,
  canUseScheduleCadence,
  cheapestPlanWith,
  nextPeriodStart,
  planHasFeature,
  usageState,
} from '../src/plans';

describe('plan limits', () => {
  it('matches the published prices and run allowances', () => {
    expect(PLAN_LIMITS.FREE).toMatchObject({ priceMonthlyUsd: 0, runsPerMonth: 8, sites: 1, retentionDays: 30, watermark: true });
    expect(PLAN_LIMITS.STARTER).toMatchObject({ priceMonthlyUsd: 49, runsPerMonth: 60, retentionDays: 90 });
    expect(PLAN_LIMITS.GROWTH).toMatchObject({ priceMonthlyUsd: 199, runsPerMonth: 250, api: true, webhooks: true });
    expect(PLAN_LIMITS.AGENCY).toMatchObject({ priceMonthlyUsd: 499, runsPerMonth: 750, whiteLabel: true });
  });

  it('prices annual plans at ten months', () => {
    for (const limits of Object.values(PLAN_LIMITS)) expect(limits.priceAnnualUsd).toBe(limits.priceMonthlyUsd * 10);
  });
});

describe('features', () => {
  it('finds the cheapest plan with a feature', () => {
    expect(cheapestPlanWith('api')).toBe('GROWTH');
    expect(cheapestPlanWith('whiteLabel')).toBe('AGENCY');
    expect(cheapestPlanWith('pdfReports')).toBe('FREE');
    expect(planHasFeature('STARTER', 'emailAlerts')).toBe(true);
    expect(planHasFeature('FREE', 'slack')).toBe(false);
  });

  it('limits Free to four built-in personas and no custom ones', () => {
    expect(canUsePersona('FREE', { isBuiltIn: true, slug: 'margaret' })).toBe(true);
    expect(canUsePersona('FREE', { isBuiltIn: true, slug: 'alex' })).toBe(false);
    expect(canUsePersona('FREE', { isBuiltIn: false, slug: 'custom' })).toBe(false);
    expect(canUsePersona('STARTER', { isBuiltIn: true, slug: 'alex' })).toBe(true);
    expect(canUsePersona('GROWTH', { isBuiltIn: false, slug: 'custom' })).toBe(true);
    expect(canCreateCustomPersona('GROWTH', 9)).toBe(true);
    expect(canCreateCustomPersona('GROWTH', 10)).toBe(false);
    expect(canCreateCustomPersona('AGENCY', 1000)).toBe(true);
  });

  it('classifies schedules and checks the cadence against the plan', () => {
    expect(cadenceForSchedule('DEPLOY', null)).toBe('DEPLOY');
    expect(cadenceForSchedule('CRON', '0 3 * * 1')).toBe('WEEKLY');
    expect(cadenceForSchedule('CRON', '0 3 * * *')).toBe('DAILY');
    expect(canUseScheduleCadence('FREE', 'WEEKLY')).toBe(false);
    expect(canUseScheduleCadence('STARTER', 'WEEKLY')).toBe(true);
    expect(canUseScheduleCadence('STARTER', 'DAILY')).toBe(false);
    expect(canUseScheduleCadence('GROWTH', 'DEPLOY')).toBe(true);
  });
});

describe('usage', () => {
  it('warns at 80% and blocks at 100%', () => {
    expect(usageState('FREE', 6)).toMatchObject({ warning: false, blocked: false, remaining: 2, percent: 75 });
    expect(usageState('FREE', 7)).toMatchObject({ warning: true, blocked: false, remaining: 1 });
    expect(usageState('FREE', 8)).toMatchObject({ warning: true, blocked: true, remaining: 0, percent: 100 });
    expect(usageState('FREE', 12).remaining).toBe(0);
  });

  it('refuses to queue past the limit', () => {
    expect(canQueueRuns('FREE', 0, 8)).toEqual({ ok: true, remaining: 8 });
    expect(canQueueRuns('FREE', 1, 8)).toEqual({ ok: false, remaining: 7 });
    expect(canQueueRuns('FREE', 0, 0).ok).toBe(false);
    expect(canQueueRuns('STARTER', 59, 1).ok).toBe(true);
  });
});

describe('billing periods', () => {
  it('moves to the same day next month', () => {
    expect(nextPeriodStart(new Date('2026-03-15T10:00:00Z')).toISOString()).toBe('2026-04-15T10:00:00.000Z');
  });

  it('clamps to the last day of shorter months', () => {
    expect(nextPeriodStart(new Date('2026-01-31T00:00:00Z')).toISOString()).toBe('2026-02-28T00:00:00.000Z');
    expect(nextPeriodStart(new Date('2028-01-31T00:00:00Z')).toISOString()).toBe('2028-02-29T00:00:00.000Z');
  });

  it('crosses the year boundary', () => {
    expect(nextPeriodStart(new Date('2026-12-10T00:00:00Z')).toISOString()).toBe('2027-01-10T00:00:00.000Z');
  });
});
