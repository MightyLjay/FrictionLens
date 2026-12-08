// Schedules (section 10). The Schedule table is the source of truth; each enabled CRON
// schedule has a BullMQ job scheduler (repeatable job) with the same id that fires a
// `schedules` job. DEPLOY schedules have no timer: they hold the journeys and personas used
// when the API starts a batch on deploy without naming any.
import { cadenceForSchedule, canUseScheduleCadence, getPlanLimits, type ScheduleInput } from '@fl/shared';
import { getQueue, isValidCron, isValidTimezone, nextCronRun } from '@fl/shared/server';
import type { Schedule } from '../generated/prisma/client';
import { prisma } from '../index';
import { ForbiddenError, NotFoundError, ValidationError } from '../tenant';
import { audit } from './common';

export function schedulerId(scheduleId: string): string {
  return `schedule-${scheduleId}`;
}

/** Creates, updates or removes the BullMQ job scheduler for a schedule. */
export async function syncScheduleTimer(schedule: Schedule): Promise<void> {
  const queue = await getQueue('schedules');
  if (!schedule.enabled || schedule.trigger !== 'CRON' || !schedule.cron) {
    await queue.removeJobScheduler(schedulerId(schedule.id));
    return;
  }
  await queue.upsertJobScheduler(
    schedulerId(schedule.id),
    { pattern: schedule.cron, tz: schedule.timezone },
    { name: 'schedule', data: { scheduleId: schedule.id }, opts: { attempts: 2, backoff: { type: 'fixed', delay: 60_000 } } },
  );
}

/** Makes the job schedulers match the table (run on worker start). */
export async function syncAllScheduleTimers(): Promise<{ active: number; removed: number }> {
  const queue = await getQueue('schedules');
  const schedules = await prisma.schedule.findMany({ where: { enabled: true, trigger: 'CRON' } });
  const wanted = new Set(schedules.map((s) => schedulerId(s.id)));
  let removed = 0;
  for (const existing of await queue.getJobSchedulers(0, -1)) {
    const id = existing.id ?? existing.key;
    if (id && id.startsWith('schedule-') && !wanted.has(id)) {
      await queue.removeJobScheduler(id);
      removed++;
    }
  }
  for (const s of schedules) {
    await syncScheduleTimer(s);
    const next = s.cron ? nextCronRun(s.cron, s.timezone) : null;
    if (next && next.getTime() !== s.nextRunAt?.getTime()) {
      await prisma.schedule.update({ where: { id: s.id }, data: { nextRunAt: next } });
    }
  }
  return { active: schedules.length, removed };
}

async function validateSchedule(ctx: { organizationId: string }, siteId: string, input: ScheduleInput) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
  const cadence = cadenceForSchedule(input.trigger, input.cron);
  if (!canUseScheduleCadence(org.plan, cadence)) {
    const name = getPlanLimits(org.plan).name;
    throw new ForbiddenError(
      cadence === 'WEEKLY'
        ? `Schedules are not included in the ${name} plan. Upgrade to Starter or above.`
        : `${cadence === 'DEPLOY' ? 'On-deploy' : 'Daily'} schedules need the Growth plan or above (you are on ${name}).`,
    );
  }
  if (input.trigger === 'CRON') {
    if (!isValidTimezone(input.timezone)) throw new ValidationError(`Unknown time zone "${input.timezone}".`);
    if (!input.cron || !isValidCron(input.cron, input.timezone)) throw new ValidationError('That cron expression is not valid.');
  }
  const site = await prisma.site.findFirst({ where: { id: siteId, organizationId: ctx.organizationId } });
  if (!site) throw new NotFoundError('Site not found');
  const journeys = await prisma.journey.count({
    where: { id: { in: input.journeyIds }, organizationId: ctx.organizationId, siteId, archivedAt: null },
  });
  if (journeys !== new Set(input.journeyIds).size) throw new ValidationError('One or more journeys were not found.');
  const personas = await prisma.persona.count({
    where: { id: { in: input.personaIds }, archivedAt: null, OR: [{ organizationId: ctx.organizationId }, { organizationId: null }] },
  });
  if (personas !== new Set(input.personaIds).size) throw new ValidationError('One or more personas were not found.');
  return site;
}

export async function saveSchedule(
  ctx: { organizationId: string; userId?: string | null },
  siteId: string,
  input: ScheduleInput,
  scheduleId?: string,
): Promise<Schedule> {
  await validateSchedule(ctx, siteId, input);
  const nextRunAt = input.trigger === 'CRON' && input.cron && input.enabled ? nextCronRun(input.cron, input.timezone) : null;
  const data = {
    name: input.name,
    trigger: input.trigger,
    cron: input.trigger === 'CRON' ? (input.cron ?? null) : null,
    timezone: input.timezone,
    journeyIds: [...new Set(input.journeyIds)],
    personaIds: [...new Set(input.personaIds)],
    enabled: input.enabled,
    nextRunAt,
  };
  let schedule: Schedule;
  if (scheduleId) {
    const existing = await prisma.schedule.findFirst({ where: { id: scheduleId, organizationId: ctx.organizationId, siteId } });
    if (!existing) throw new NotFoundError('Schedule not found');
    schedule = await prisma.schedule.update({ where: { id: existing.id }, data });
  } else {
    schedule = await prisma.schedule.create({ data: { ...data, organizationId: ctx.organizationId, siteId } });
  }
  await syncScheduleTimer(schedule);
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: scheduleId ? 'schedule.updated' : 'schedule.created',
    targetType: 'Schedule',
    targetId: schedule.id,
    metadata: { trigger: schedule.trigger, cron: schedule.cron, enabled: schedule.enabled },
  });
  return schedule;
}

export async function deleteSchedule(ctx: { organizationId: string; userId?: string | null }, scheduleId: string): Promise<void> {
  const existing = await prisma.schedule.findFirst({ where: { id: scheduleId, organizationId: ctx.organizationId } });
  if (!existing) throw new NotFoundError('Schedule not found');
  await prisma.schedule.delete({ where: { id: existing.id } });
  await (await getQueue('schedules')).removeJobScheduler(schedulerId(existing.id));
  await audit(prisma, { organizationId: ctx.organizationId, userId: ctx.userId, action: 'schedule.deleted', targetType: 'Schedule', targetId: existing.id });
}
