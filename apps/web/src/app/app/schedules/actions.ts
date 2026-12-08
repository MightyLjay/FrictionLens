'use server';

import { revalidatePath } from 'next/cache';
import { prisma, scoped } from '@fl/db';
import { deleteSchedule, saveSchedule } from '@fl/db/services';
import { SCHEDULE_PRESETS, ScheduleInputSchema } from '@fl/shared';
import { actionError, formList, formString, type ActionState } from '@/lib/actions';
import { requireTenant } from '@/lib/session';

/** Turns the form's preset choice into a trigger and cron expression. */
function triggerAndCron(formData: FormData): { trigger: 'CRON' | 'DEPLOY'; cron: string | null } {
  const preset = formString(formData, 'preset');
  if (preset === 'deploy') return { trigger: 'DEPLOY', cron: null };
  if (preset === 'daily' || preset === 'weekly') return { trigger: 'CRON', cron: SCHEDULE_PRESETS[preset].cron };
  return { trigger: 'CRON', cron: formString(formData, 'cron').trim() || null };
}

export async function saveScheduleAction(siteId: string, scheduleId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const { trigger, cron } = triggerAndCron(formData);
    const input = ScheduleInputSchema.parse({
      name: formString(formData, 'name'),
      trigger,
      cron,
      timezone: formString(formData, 'timezone') || 'UTC',
      journeyIds: formList(formData, 'journeyIds'),
      personaIds: formList(formData, 'personaIds'),
      enabled: formData.get('enabled') === 'on',
    });
    const schedule = await saveSchedule(ctx, siteId, input, scheduleId ?? undefined);
    revalidatePath(`/app/sites/${siteId}/schedules`);
    return { ok: true, message: scheduleId ? `Saved “${schedule.name}”.` : `Created “${schedule.name}”.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function toggleScheduleAction(siteId: string, scheduleId: string, enabled: boolean, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  const s = await prisma.schedule.findFirst({ where: scoped(ctx, { id: scheduleId, siteId }) });
  if (!s) return;
  await saveSchedule(
    ctx,
    siteId,
    { name: s.name, trigger: s.trigger, cron: s.cron, timezone: s.timezone, journeyIds: s.journeyIds, personaIds: s.personaIds, enabled },
    s.id,
  );
  revalidatePath(`/app/sites/${siteId}/schedules`);
}

export async function deleteScheduleAction(siteId: string, scheduleId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await deleteSchedule(ctx, scheduleId);
  revalidatePath(`/app/sites/${siteId}/schedules`);
}
