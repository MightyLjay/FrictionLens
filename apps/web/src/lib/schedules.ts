import { SCHEDULE_PRESETS } from '@fl/shared';

export type SchedulePreset = 'daily' | 'weekly' | 'deploy' | 'custom';

/** Which preset of the schedule form a stored schedule corresponds to. */
export function presetFor(trigger: 'CRON' | 'DEPLOY', cron: string | null): SchedulePreset {
  if (trigger === 'DEPLOY') return 'deploy';
  if (cron === SCHEDULE_PRESETS.daily.cron) return 'daily';
  if (cron === SCHEDULE_PRESETS.weekly.cron) return 'weekly';
  return 'custom';
}
