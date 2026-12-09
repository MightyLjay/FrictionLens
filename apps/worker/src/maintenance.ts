// Housekeeping jobs (sections 7 and 11): media retention, monthly ownership re-checks,
// usage period resets, runs left behind by a stopped worker, and (on the live demo) expired
// visitor sandboxes.
import { prisma } from '@fl/db';
import { deleteExpiredDemoVisitors, ensureCurrentPeriod, memberEmails, refundRuns, verifySite } from '@fl/db/services';
import { emailElements, sendEmail } from '@fl/emails';
import { getPlanLimits } from '@fl/shared';
import { appUrl, createLogger, demoMode, env, getQueue, REVERIFY_AFTER_DAYS, storage, storageKeys, type MaintenanceJobData } from '@fl/shared/server';
import { afterRunFinished } from './runs/execute';

const log = createLogger('worker.maintenance');
const DAY = 24 * 3600 * 1000;
const RETENTION_BATCH = 500;

/** Repeatable maintenance jobs: [task, cron]. */
export const MAINTENANCE_SCHEDULE: [MaintenanceJobData['task'], string][] = [
  ['stale-runs', '*/5 * * * *'],
  ['reset-usage', '7 * * * *'],
  ['retention', '30 2 * * *'],
  ['reverify-sites', '45 2 * * *'],
];

/** Only on the live demo (DEMO_MODE). */
const DEMO_SCHEDULE: [MaintenanceJobData['task'], string][] = [['demo-cleanup', '*/15 * * * *']];

export async function registerMaintenanceJobs(): Promise<void> {
  const queue = await getQueue('maintenance');
  for (const [task, pattern] of [...MAINTENANCE_SCHEDULE, ...(demoMode() ? DEMO_SCHEDULE : [])]) {
    await queue.upsertJobScheduler(`maintenance-${task}`, { pattern, tz: 'UTC' }, { name: task, data: { task } });
  }
}

/** Runs that have been RUNNING far longer than the time cap belonged to a worker that stopped. */
export async function failStaleRuns(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - (env().MAX_RUN_MINUTES + 5) * 60_000);
  const stale = await prisma.run.findMany({ where: { status: 'RUNNING', startedAt: { lt: cutoff } }, select: { id: true, batchId: true, organizationId: true, stepsCount: true } });
  for (const run of stale) {
    const changed = await prisma.run.updateMany({
      where: { id: run.id, status: 'RUNNING' },
      data: {
        status: 'ERROR',
        outcomeReason: 'The test worker stopped while this run was in progress. Retry the run.',
        errorMessage: 'Worker stopped',
        finishedAt: now,
      },
    });
    if (changed.count && run.stepsCount === 0) await refundRuns(prisma, run.organizationId, 1);
    await afterRunFinished(run.batchId);
  }
  return stale.length;
}

export async function resetUsagePeriods(now = new Date()): Promise<number> {
  const due = await prisma.organization.findMany({ where: { periodResetsAt: { lte: now } } });
  for (const org of due) await ensureCurrentPeriod(prisma, org, now);
  return due.length;
}

/** Deletes screenshots, video and traces after the plan's retention period (90 days, 30 on Free). */
export async function applyRetention(now = new Date()): Promise<number> {
  let cleaned = 0;
  const orgs = await prisma.organization.findMany({ select: { id: true, plan: true } });
  for (const org of orgs) {
    const cutoff = new Date(now.getTime() - getPlanLimits(org.plan).retentionDays * DAY);
    // Batches of 500; each cleaned run drops out of the query, so this ends when none are left.
    for (;;) {
      const runs = await prisma.run.findMany({
        where: {
          organizationId: org.id,
          finishedAt: { lt: cutoff },
          OR: [{ videoUrl: { not: null } }, { traceUrl: { not: null } }, { steps: { some: { screenshotUrl: { not: null } } } }],
        },
        select: { id: true },
        take: RETENTION_BATCH,
      });
      for (const run of runs) {
        await storage().deletePrefix(storageKeys.runPrefix(org.id, run.id));
        await prisma.$transaction([
          prisma.run.update({ where: { id: run.id }, data: { videoUrl: null, traceUrl: null } }),
          prisma.step.updateMany({ where: { runId: run.id }, data: { screenshotUrl: null } }),
        ]);
        cleaned++;
      }
      if (runs.length < RETENTION_BATCH) break;
    }
  }
  await prisma.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.workerHeartbeat.deleteMany({ where: { lastSeenAt: { lt: new Date(now.getTime() - DAY) } } });
  return cleaned;
}

/** Re-checks ownership of sites verified more than 30 days ago; failures pause tests and email the owners. */
export async function reverifySites(now = new Date()): Promise<{ checked: number; failed: number }> {
  const due = await prisma.site.findMany({
    where: { verifiedAt: { lt: new Date(now.getTime() - REVERIFY_AFTER_DAYS * DAY) } },
    select: { id: true, organizationId: true, name: true, baseUrl: true },
  });
  let failed = 0;
  for (const site of due) {
    try {
      const { result } = await verifySite(null, site.id);
      if (!result.ok) {
        failed++;
        await sendEmail({
          to: await memberEmails(site.organizationId, { adminsOnly: true }),
          subject: `Tests are paused for ${site.name}`,
          react: emailElements.siteUnverified({ siteName: site.name, siteUrl: site.baseUrl, settingsUrl: appUrl(`/app/sites/${site.id}/settings`) }),
        }).catch((err) => log.warn({ err: (err as Error).message }, 'site-unverified email failed'));
      }
    } catch (err) {
      log.warn({ siteId: site.id, err: (err as Error).message }, 're-verification failed to run');
    }
  }
  return { checked: due.length, failed };
}

/** Live demo: deletes visitor sandboxes older than DEMO_SANDBOX_HOURS, with their screenshots and videos. */
export async function cleanUpDemoSandboxes(now = new Date()): Promise<{ users: number; organizations: number }> {
  const cutoff = new Date(now.getTime() - env().DEMO_SANDBOX_HOURS * 3600 * 1000);
  const { users, organizationIds } = await deleteExpiredDemoVisitors(cutoff);
  for (const id of organizationIds) await storage().deletePrefix(storageKeys.orgPrefix(id));
  if (users) log.info({ users, organizations: organizationIds.length }, 'deleted expired demo sandboxes');
  return { users, organizations: organizationIds.length };
}

export async function runMaintenance(task: MaintenanceJobData['task']): Promise<unknown> {
  switch (task) {
    case 'stale-runs':
      return { failed: await failStaleRuns() };
    case 'reset-usage':
      return { reset: await resetUsagePeriods() };
    case 'retention':
      return { cleanedRuns: await applyRetention() };
    case 'reverify-sites':
      return reverifySites();
    case 'demo-cleanup':
      return cleanUpDemoSandboxes();
  }
}
