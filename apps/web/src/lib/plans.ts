// Plan copy shared by the landing page, the pricing page and billing settings.
import { pluralize, type Plan, type PlanLimits } from '@fl/shared';

export const PLAN_ORDER: Plan[] = ['FREE', 'STARTER', 'GROWTH', 'AGENCY'];

/** Short descriptions under each plan name. */
export const PLAN_BLURBS: Record<Plan, string> = {
  FREE: 'Try it on one site.',
  STARTER: 'Weekly checks for one site.',
  GROWTH: 'For teams that ship every week.',
  AGENCY: 'For agencies testing client sites.',
};

/** Bullet points for a plan card. */
export function planFeatures(p: PlanLimits): string[] {
  const personas =
    p.builtInPersonas === Infinity
      ? p.customPersonas === Infinity
        ? 'All built-in + unlimited custom personas'
        : p.customPersonas > 0
          ? `All built-in + ${p.customPersonas} custom personas`
          : 'All built-in personas'
      : `${p.builtInPersonas} built-in personas`;
  const schedules = !p.scheduleCadences.length
    ? 'No schedules'
    : p.scheduleCadences.includes('DAILY')
      ? 'Daily, weekly and on-deploy schedules'
      : 'Weekly schedules';
  return [
    `${pluralize(p.sites, 'site')}`,
    `${p.runsPerMonth} runs per month`,
    personas,
    schedules,
    `${pluralize(p.seats, 'seat')}`,
    `${p.retentionDays}-day media retention`,
    ...p.extras.filter((e) => !/retention|seats/i.test(e)),
  ];
}
