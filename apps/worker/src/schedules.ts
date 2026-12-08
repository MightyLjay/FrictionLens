// A schedule's timer fired: start a batch, or skip it and email the team when the site is
// unverified, the plan does not include the cadence, or the run limit is reached.
import { prisma, LimitError } from '@fl/db';
import { createBatch, memberEmails } from '@fl/db/services';
import { emailElements, sendEmail } from '@fl/emails';
import { cadenceForSchedule, canUseScheduleCadence } from '@fl/shared';
import { appUrl, createLogger, nextCronRun } from '@fl/shared/server';

const log = createLogger('worker.schedules');

async function skip(schedule: { id: string; organizationId: string; name: string }, siteName: string, reason: string, email: boolean) {
  log.info({ scheduleId: schedule.id, reason }, 'scheduled batch skipped');
  if (!email) return;
  await sendEmail({
    to: await memberEmails(schedule.organizationId, { adminsOnly: true }),
    subject: `Scheduled tests for ${siteName} were skipped`,
    react: emailElements.scheduleSkipped({ siteName, scheduleName: schedule.name, reason, billingUrl: appUrl('/app/settings/billing') }),
  }).catch((err) => log.warn({ err: (err as Error).message }, 'schedule-skipped email failed'));
}

export async function runSchedule(scheduleId: string): Promise<string | null> {
  const schedule = await prisma.schedule.findUnique({ where: { id: scheduleId }, include: { site: true, organization: true } });
  if (!schedule || !schedule.enabled || schedule.trigger !== 'CRON') return null;
  const now = new Date();
  await prisma.schedule.update({
    where: { id: schedule.id },
    data: { lastRunAt: now, nextRunAt: schedule.cron ? nextCronRun(schedule.cron, schedule.timezone, now) : null },
  });

  if (!canUseScheduleCadence(schedule.organization.plan, cadenceForSchedule(schedule.trigger, schedule.cron))) {
    await skip(schedule, schedule.site.name, 'your plan no longer includes this schedule. Upgrade to turn it back on.', true);
    return null;
  }
  if (!schedule.site.verifiedAt) {
    await skip(schedule, schedule.site.name, 'the site is not verified. Verify it again under the site settings.', true);
    return null;
  }
  try {
    const { batch } = await createBatch({
      organizationId: schedule.organizationId,
      siteId: schedule.siteId,
      triggeredBy: 'SCHEDULE',
      scheduleId: schedule.id,
      journeyIds: schedule.journeyIds,
      personaIds: schedule.personaIds,
    });
    log.info({ scheduleId: schedule.id, batchId: batch.id }, 'scheduled batch queued');
    return batch.id;
  } catch (err) {
    if (err instanceof LimitError) {
      await skip(schedule, schedule.site.name, err.message, true);
      return null;
    }
    const status = (err as { status?: number }).status;
    if (status && status < 500) {
      // Configuration problems (a deleted journey, a persona outside the plan) will not fix themselves on retry.
      await skip(schedule, schedule.site.name, (err as Error).message, true);
      return null;
    }
    throw err;
  }
}
