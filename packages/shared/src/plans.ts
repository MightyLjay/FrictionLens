// Plan limits: the single source of truth for the UI and every server-side check.
// One run = one persona attempting one journey. Limits assume ~$0.25 per run and a
// gross margin of at least 70%.
import type { Plan, ScheduleTrigger } from './enums';

export type ScheduleCadence = 'WEEKLY' | 'DAILY' | 'DEPLOY';

export interface PlanLimits {
  plan: Plan;
  name: string;
  priceMonthlyUsd: number;
  /** Annual price: 2 months free. */
  priceAnnualUsd: number;
  sites: number;
  runsPerMonth: number;
  /** Number of built-in personas available (Infinity = all). */
  builtInPersonas: number;
  /** Custom personas allowed (0 = none, Infinity = unlimited). */
  customPersonas: number;
  scheduleCadences: ScheduleCadence[];
  seats: number;
  retentionDays: number;
  watermark: boolean;
  pdfReports: boolean;
  emailAlerts: boolean;
  slack: boolean;
  api: boolean;
  webhooks: boolean;
  githubAction: boolean;
  whiteLabel: boolean;
  /** BullMQ priority: lower runs first. */
  queuePriority: number;
  extras: string[];
}

const annual = (monthly: number) => monthly * 10;

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  FREE: {
    plan: 'FREE',
    name: 'Free',
    priceMonthlyUsd: 0,
    priceAnnualUsd: 0,
    sites: 1,
    runsPerMonth: 8,
    builtInPersonas: 4,
    customPersonas: 0,
    scheduleCadences: [],
    seats: 1,
    retentionDays: 30,
    watermark: true,
    pdfReports: true,
    emailAlerts: false,
    slack: false,
    api: false,
    webhooks: false,
    githubAction: false,
    whiteLabel: false,
    queuePriority: 20,
    extras: ['Watermarked report', '30-day retention'],
  },
  STARTER: {
    plan: 'STARTER',
    name: 'Starter',
    priceMonthlyUsd: 49,
    priceAnnualUsd: annual(49),
    sites: 1,
    runsPerMonth: 60,
    builtInPersonas: Infinity,
    customPersonas: 0,
    scheduleCadences: ['WEEKLY'],
    seats: 3,
    retentionDays: 90,
    watermark: false,
    pdfReports: true,
    emailAlerts: true,
    slack: false,
    api: false,
    webhooks: false,
    githubAction: false,
    whiteLabel: false,
    queuePriority: 10,
    extras: ['PDF reports', 'Email alerts'],
  },
  GROWTH: {
    plan: 'GROWTH',
    name: 'Growth',
    priceMonthlyUsd: 199,
    priceAnnualUsd: annual(199),
    sites: 5,
    runsPerMonth: 250,
    builtInPersonas: Infinity,
    customPersonas: 10,
    scheduleCadences: ['WEEKLY', 'DAILY', 'DEPLOY'],
    seats: 5,
    retentionDays: 90,
    watermark: false,
    pdfReports: true,
    emailAlerts: true,
    slack: true,
    api: true,
    webhooks: true,
    githubAction: true,
    whiteLabel: false,
    queuePriority: 5,
    extras: ['Slack', 'API', 'Webhooks', 'GitHub Action'],
  },
  AGENCY: {
    plan: 'AGENCY',
    name: 'Agency',
    priceMonthlyUsd: 499,
    priceAnnualUsd: annual(499),
    sites: 20,
    runsPerMonth: 750,
    builtInPersonas: Infinity,
    customPersonas: Infinity,
    scheduleCadences: ['WEEKLY', 'DAILY', 'DEPLOY'],
    seats: 10,
    retentionDays: 90,
    watermark: false,
    pdfReports: true,
    emailAlerts: true,
    slack: true,
    api: true,
    webhooks: true,
    githubAction: true,
    whiteLabel: true,
    queuePriority: 1,
    extras: ['White-label reports', '10 seats', 'Priority queue'],
  },
};

/** Built-in personas available on Free (the onboarding defaults). */
export const FREE_PLAN_PERSONA_SLUGS = ['jordan', 'margaret', 'priya', 'sam'] as const;

export const PAID_PLANS: Plan[] = ['STARTER', 'GROWTH', 'AGENCY'];

export function getPlanLimits(plan: Plan): PlanLimits {
  return PLAN_LIMITS[plan];
}

export type PlanFeature = 'emailAlerts' | 'slack' | 'api' | 'webhooks' | 'githubAction' | 'whiteLabel' | 'pdfReports';

export function planHasFeature(plan: Plan, feature: PlanFeature): boolean {
  return PLAN_LIMITS[plan][feature];
}

/** The cheapest plan that includes a feature, for upgrade prompts. */
export function cheapestPlanWith(feature: PlanFeature): Plan {
  return (['FREE', 'STARTER', 'GROWTH', 'AGENCY'] as Plan[]).find((p) => PLAN_LIMITS[p][feature]) ?? 'AGENCY';
}

export function canUsePersona(plan: Plan, persona: { isBuiltIn: boolean; slug: string }): boolean {
  if (!persona.isBuiltIn) return PLAN_LIMITS[plan].customPersonas > 0;
  if (PLAN_LIMITS[plan].builtInPersonas === Infinity) return true;
  return (FREE_PLAN_PERSONA_SLUGS as readonly string[]).includes(persona.slug);
}

export function canCreateCustomPersona(plan: Plan, existingCustom: number): boolean {
  return existingCustom < PLAN_LIMITS[plan].customPersonas;
}

export function cadenceForSchedule(trigger: ScheduleTrigger, cron: string | null | undefined): ScheduleCadence {
  if (trigger === 'DEPLOY') return 'DEPLOY';
  // A cron whose day-of-week field is not "*" runs weekly; anything else runs daily or more often.
  const parts = (cron ?? '').trim().split(/\s+/);
  const dayOfWeek = parts[4] ?? '*';
  const dayOfMonth = parts[2] ?? '*';
  return dayOfWeek !== '*' || dayOfMonth !== '*' ? 'WEEKLY' : 'DAILY';
}

export function canUseScheduleCadence(plan: Plan, cadence: ScheduleCadence): boolean {
  return PLAN_LIMITS[plan].scheduleCadences.includes(cadence);
}

export interface UsageState {
  used: number;
  limit: number;
  percent: number;
  /** At or above 80%: show a banner and send one email per period. */
  warning: boolean;
  /** At or above 100%: block new runs. */
  blocked: boolean;
  remaining: number;
}

export function usageState(plan: Plan, used: number): UsageState {
  const limit = PLAN_LIMITS[plan].runsPerMonth;
  const percent = limit === 0 ? 100 : Math.round((used / limit) * 100);
  return {
    used,
    limit,
    percent,
    warning: used >= limit * 0.8,
    blocked: used >= limit,
    remaining: Math.max(0, limit - used),
  };
}

/** Can `requested` more runs be queued without passing the plan limit? */
export function canQueueRuns(plan: Plan, used: number, requested: number): { ok: boolean; remaining: number } {
  const limit = PLAN_LIMITS[plan].runsPerMonth;
  const remaining = Math.max(0, limit - used);
  return { ok: requested > 0 && requested <= remaining, remaining };
}

/** Start of the next monthly period after `from` (same day of month, clamped). */
export function nextPeriodStart(from: Date): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

export const PLAN_FAQ_COST_PER_RUN_USD = 0.25;
