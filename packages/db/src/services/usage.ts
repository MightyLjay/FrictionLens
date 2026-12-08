// Monthly run usage per organization (section 11): reserve runs when a batch is queued,
// refund runs that never really ran, and roll the period forward when it ends.
import { getPlanLimits, nextPeriodStart, usageState, type UsageState } from '@fl/shared';
import type { Organization } from '../generated/prisma/client';
import { prisma, type TxClient } from '../index';
import { LimitError } from '../tenant';

type Db = typeof prisma | TxClient;

/** The first period end after `now`, stepping monthly from `from`. */
export function rollPeriod(from: Date, now = new Date()): Date {
  let next = from;
  while (next <= now) next = nextPeriodStart(next);
  return next;
}

/**
 * Resets the run counter when the organization's period has ended. Paid plans also reset
 * from the Stripe webhook at the start of each billing period; this covers Free and any
 * missed webhook.
 */
export async function ensureCurrentPeriod(db: Db, org: Organization, now = new Date()): Promise<Organization> {
  if (org.periodResetsAt > now) return org;
  // The periodResetsAt condition makes concurrent resets harmless: only one of them matches.
  await db.organization.updateMany({
    where: { id: org.id, periodResetsAt: org.periodResetsAt },
    data: { runsUsedThisPeriod: 0, usageWarningSentAt: null, periodResetsAt: rollPeriod(org.periodResetsAt, now) },
  });
  return db.organization.findUniqueOrThrow({ where: { id: org.id } });
}

export async function currentUsage(orgId: string, db: Db = prisma): Promise<{ org: Organization; usage: UsageState }> {
  const org = await ensureCurrentPeriod(db, await db.organization.findUniqueOrThrow({ where: { id: orgId } }));
  return { org, usage: usageState(org.plan, org.runsUsedThisPeriod) };
}

export function limitMessage(org: Pick<Organization, 'plan' | 'runsUsedThisPeriod'>, requested: number): string {
  const limits = getPlanLimits(org.plan);
  const remaining = Math.max(0, limits.runsPerMonth - org.runsUsedThisPeriod);
  if (remaining === 0) {
    return `You have used all ${limits.runsPerMonth} runs included in the ${limits.name} plan this month. Upgrade to run more tests.`;
  }
  return `This batch needs ${requested} runs but only ${remaining} of your ${limits.runsPerMonth} monthly runs are left. Pick fewer journeys or personas, or upgrade.`;
}

/**
 * Atomically adds `count` runs to the period's usage, or throws LimitError when that would
 * pass the plan limit. Returns usage before and after.
 */
export async function reserveRuns(
  db: Db,
  org: Organization,
  count: number,
): Promise<{ before: UsageState; after: UsageState }> {
  const limit = getPlanLimits(org.plan).runsPerMonth;
  const updated = await db.organization.updateMany({
    where: { id: org.id, runsUsedThisPeriod: { lte: limit - count } },
    data: { runsUsedThisPeriod: { increment: count } },
  });
  if (updated.count === 0) {
    const fresh = await db.organization.findUniqueOrThrow({ where: { id: org.id } });
    throw new LimitError(limitMessage(fresh, count), nextPlan(org.plan));
  }
  const fresh = await db.organization.findUniqueOrThrow({ where: { id: org.id } });
  return {
    before: usageState(org.plan, fresh.runsUsedThisPeriod - count),
    after: usageState(org.plan, fresh.runsUsedThisPeriod),
  };
}

/** Gives back runs that never ran (canceled before starting, or failed on our side before any step). */
export async function refundRuns(db: Db, organizationId: string, count: number): Promise<void> {
  if (count <= 0) return;
  await db.$executeRaw`UPDATE "Organization" SET "runsUsedThisPeriod" = GREATEST(0, "runsUsedThisPeriod" - ${count}) WHERE "id" = ${organizationId}`;
}

function nextPlan(plan: Organization['plan']): string | undefined {
  const order: Organization['plan'][] = ['FREE', 'STARTER', 'GROWTH', 'AGENCY'];
  return order[order.indexOf(plan) + 1];
}
