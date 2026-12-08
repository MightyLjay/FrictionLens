// Zod schemas for every LLM output and every API input.
import { z } from 'zod';
import { SuccessCriteriaSchema } from './criteria';
import {
  CREDENTIAL_KINDS,
  FINDING_CATEGORIES,
  FINDING_STATUSES,
  INPUT_MODES,
  NETWORK_PROFILES,
  ROLES,
  SCHEDULE_TRIGGERS,
  SEVERITIES,
  SITE_ENVIRONMENTS,
  SITE_TYPES,
  WEBHOOK_EVENTS,
} from './enums';

// ---------------------------------------------------------------------------
// Agent (tool `take_action`, section 5.4)
// ---------------------------------------------------------------------------

export const AGENT_ACTION_TYPES = [
  'click',
  'type',
  'select',
  'press_key',
  'scroll',
  'navigate_back',
  'wait',
  'goal_reached',
  'give_up',
] as const;
export type AgentActionType = (typeof AGENT_ACTION_TYPES)[number];

export const FEELINGS = ['calm', 'unsure', 'frustrated', 'distrustful', 'pleased'] as const;
export type Feeling = (typeof FEELINGS)[number];

export const ALLOWED_KEYS = [
  'Tab',
  'Shift+Tab',
  'Enter',
  'Space',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageDown',
  'PageUp',
  'Home',
  'End',
  'Backspace',
] as const;

export const AgentFindingSchema = z.object({
  category: z.enum(FINDING_CATEGORIES),
  severity: z.enum(SEVERITIES),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(3).max(1500),
  elementId: z.number().int().nullable().optional(),
  suggestedFix: z.string().trim().min(3).max(1000),
});
export type AgentFinding = z.infer<typeof AgentFindingSchema>;

export const AgentActionSchema = z
  .object({
    type: z.enum(AGENT_ACTION_TYPES),
    targetId: z.number().int().nullable().optional(),
    text: z.string().max(500).nullable().optional(),
    key: z.string().max(40).nullable().optional(),
    direction: z.enum(['up', 'down']).nullable().optional(),
    reason: z.string().trim().max(600).default(''),
  })
  .superRefine((a, ctx) => {
    if ((a.type === 'click' || a.type === 'select') && a.targetId == null) {
      ctx.addIssue({ code: 'custom', message: `"${a.type}" needs a targetId from the element list`, path: ['targetId'] });
    }
    if ((a.type === 'type' || a.type === 'select') && (a.text == null || a.text === '')) {
      ctx.addIssue({ code: 'custom', message: `"${a.type}" needs text`, path: ['text'] });
    }
    if (a.type === 'press_key') {
      if (!a.key) ctx.addIssue({ code: 'custom', message: '"press_key" needs a key', path: ['key'] });
      else if (!(ALLOWED_KEYS as readonly string[]).includes(normalizeKey(a.key))) {
        ctx.addIssue({ code: 'custom', message: `Unsupported key "${a.key}". Use one of: ${ALLOWED_KEYS.join(', ')}`, path: ['key'] });
      }
    }
  });
export type AgentAction = z.infer<typeof AgentActionSchema>;

export const AgentDecisionSchema = z.object({
  observation: z.string().trim().min(1).max(800),
  thought: z.string().trim().min(1).max(1000),
  feeling: z.enum(FEELINGS),
  confusion: z.number().int().min(0).max(10),
  action: AgentActionSchema,
  findings: z.array(AgentFindingSchema).max(5).default([]),
});
export type AgentDecision = z.infer<typeof AgentDecisionSchema>;

/** Accepts "shift+tab", "Shift + Tab", "tab", "enter" and returns the canonical key name. */
export function normalizeKey(key: string): string {
  const k = key.replace(/\s+/g, '').toLowerCase();
  const map: Record<string, string> = {
    tab: 'Tab',
    'shift+tab': 'Shift+Tab',
    enter: 'Enter',
    return: 'Enter',
    space: 'Space',
    ' ': 'Space',
    spacebar: 'Space',
    escape: 'Escape',
    esc: 'Escape',
    arrowup: 'ArrowUp',
    up: 'ArrowUp',
    arrowdown: 'ArrowDown',
    down: 'ArrowDown',
    arrowleft: 'ArrowLeft',
    left: 'ArrowLeft',
    arrowright: 'ArrowRight',
    right: 'ArrowRight',
    pagedown: 'PageDown',
    pageup: 'PageUp',
    home: 'Home',
    end: 'End',
    backspace: 'Backspace',
  };
  return map[k] ?? key;
}

// ---------------------------------------------------------------------------
// FAST_MODEL: merge findings after a run (section 5.7)
// ---------------------------------------------------------------------------

export const MergedFindingSchema = z.object({
  sourceIds: z.array(z.string()).min(1),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(3).max(1500),
  category: z.enum(FINDING_CATEGORIES),
  severity: z.enum(SEVERITIES),
  suggestedFix: z.string().trim().min(3).max(1000),
});
export const MergedFindingsSchema = z.object({ findings: z.array(MergedFindingSchema) });
export type MergedFindings = z.infer<typeof MergedFindingsSchema>;

// ---------------------------------------------------------------------------
// Devices and personas
// ---------------------------------------------------------------------------

export const DeviceProfileSchema = z.object({
  label: z.string().trim().min(1).max(80),
  viewport: z.object({
    width: z.number().int().min(320).max(2560),
    height: z.number().int().min(480).max(1600),
  }),
  userAgent: z.string().trim().min(10).max(400),
  isMobile: z.boolean(),
  hasTouch: z.boolean(),
  deviceScaleFactor: z.number().min(1).max(4),
});

export const PersonaInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  age: z.coerce.number().int().min(13).max(110),
  summary: z.string().trim().min(10).max(600),
  techConfidence: z.coerce.number().int().min(1).max(5),
  patience: z.coerce.number().int().min(3).max(60),
  devicePreset: z.string().trim().min(1),
  network: z.enum(NETWORK_PROFILES),
  cpuSlowdown: z.coerce.number().min(1).max(8),
  locale: z.string().trim().min(2).max(20),
  timezone: z.string().trim().min(2).max(60),
  zoomPercent: z.coerce.number().int().min(50).max(300),
  inputMode: z.enum(INPUT_MODES),
  traits: z.array(z.string().trim().min(1).max(80)).max(8),
});
export type PersonaInput = z.infer<typeof PersonaInputSchema>;

// ---------------------------------------------------------------------------
// Sites
// ---------------------------------------------------------------------------

export const HttpUrlSchema = z
  .string()
  .trim()
  .min(1, 'Enter a URL')
  .max(500)
  .transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`))
  .refine((v) => {
    try {
      const u = new URL(v);
      return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname;
    } catch {
      return false;
    }
  }, 'Enter a valid http or https URL');

export const CreateSiteInputSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80),
  baseUrl: HttpUrlSchema,
  siteType: z.enum(SITE_TYPES).default('ECOMMERCE'),
  environment: z.enum(SITE_ENVIRONMENTS).default('PRODUCTION'),
});
export type CreateSiteInput = z.infer<typeof CreateSiteInputSchema>;

const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), schema.nullable());

export const SiteSettingsInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  environment: z.enum(SITE_ENVIRONMENTS),
  siteType: z.enum(SITE_TYPES),
  monthlyVisitors: optionalNumber(z.number().int().min(0).max(1_000_000_000)),
  conversionRate: optionalNumber(z.number().min(0).max(100)),
  averageOrderValue: optionalNumber(z.number().min(0).max(1_000_000)),
  currency: z.string().trim().length(3).toUpperCase(),
  country: z.string().trim().length(2).toUpperCase(),
  allowedDomains: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/, 'Use a domain like checkout.stripe.com'),
    )
    .max(20),
  verifiedWildcard: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^\*\.([a-z0-9-]+\.)+[a-z]{2,}$/, 'Use a pattern like *.preview.example.com')
    .nullable()
    .optional(),
});
export type SiteSettingsInput = z.infer<typeof SiteSettingsInputSchema>;

export const CredentialInputSchema = z.object({
  siteId: z.string().min(1),
  label: z.string().trim().min(1).max(80),
  kind: z.enum(CREDENTIAL_KINDS).default('ACCOUNT'),
  username: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(500),
  notes: z.string().trim().max(500).optional().nullable(),
});

// ---------------------------------------------------------------------------
// Journeys
// ---------------------------------------------------------------------------

export const JourneyInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  goal: z.string().trim().min(5, 'Describe the goal in a sentence').max(600),
  startPath: z
    .string()
    .trim()
    .max(300)
    .transform((v) => (v.startsWith('/') ? v : `/${v}`))
    .default('/'),
  successCriteria: SuccessCriteriaSchema,
  stopBeforePayment: z.boolean().default(true),
  maxSteps: z.coerce.number().int().min(3).max(60).default(30),
  templateKey: z.string().trim().max(40).nullable().optional(),
});
export type JourneyInput = z.infer<typeof JourneyInputSchema>;

// ---------------------------------------------------------------------------
// Batches, findings, schedules
// ---------------------------------------------------------------------------

export const CreateBatchInputSchema = z.object({
  journeyIds: z.array(z.string().min(1)).max(20).optional(),
  personaIds: z.array(z.string().min(1)).max(20).optional(),
  targetUrlOverride: z.string().trim().url().max(500).optional(),
  commitSha: z
    .string()
    .trim()
    .regex(/^[0-9a-zA-Z._-]{4,64}$/, 'commitSha must be 4-64 letters, digits, dots, dashes or underscores')
    .optional(),
});
export type CreateBatchInput = z.infer<typeof CreateBatchInputSchema>;

export const UpdateFindingInputSchema = z.object({
  status: z.enum(FINDING_STATUSES),
});

export const BulkFindingInputSchema = z.object({
  findingIds: z.array(z.string().min(1)).min(1).max(500),
  status: z.enum(FINDING_STATUSES),
});

export const FindingFiltersSchema = z.object({
  status: z.enum(FINDING_STATUSES).optional(),
  severity: z.enum(SEVERITIES).optional(),
  category: z.enum(FINDING_CATEGORIES).optional(),
  persona: z.string().max(60).optional(),
  page: z.string().max(300).optional(),
});

export const SCHEDULE_PRESETS = {
  daily: { label: 'Daily at 03:00', cron: '0 3 * * *' },
  weekly: { label: 'Weekly on Monday at 03:00', cron: '0 3 * * 1' },
} as const;

export const ScheduleInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    trigger: z.enum(SCHEDULE_TRIGGERS),
    cron: z
      .string()
      .trim()
      .regex(/^(\S+\s+){4}\S+$/, 'Use a 5-field cron expression')
      .nullable()
      .optional(),
    timezone: z.string().trim().min(1).max(60).default('UTC'),
    journeyIds: z.array(z.string().min(1)).min(1, 'Pick at least one journey').max(20),
    personaIds: z.array(z.string().min(1)).min(1, 'Pick at least one persona').max(20),
    enabled: z.boolean().default(true),
  })
  .refine((s) => s.trigger === 'DEPLOY' || !!s.cron, { message: 'A scheduled run needs a cron expression', path: ['cron'] });
export type ScheduleInput = z.infer<typeof ScheduleInputSchema>;

// ---------------------------------------------------------------------------
// Organization settings, members, integrations
// ---------------------------------------------------------------------------

export const OrganizationInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  alertMinSeverity: z.enum(SEVERITIES),
});

export const InviteMemberInputSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  role: z.enum(ROLES).refine((r) => r !== 'OWNER', 'Invite as Admin or Member'),
});

export const ChangeRoleInputSchema = z.object({
  membershipId: z.string().min(1),
  role: z.enum(ROLES),
});

export const ApiKeyInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export const WebhookInputSchema = z.object({
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => /^https?:\/\//.test(u), 'Use an http or https URL'),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, 'Pick at least one event'),
});

export const SlackInputSchema = z.object({
  webhookUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith('https://hooks.slack.com/'), 'Use a Slack incoming webhook URL (https://hooks.slack.com/...)'),
  channelName: z.string().trim().min(1).max(80),
  minSeverity: z.enum(SEVERITIES),
});

export const CheckoutInputSchema = z.object({
  plan: z.enum(['STARTER', 'GROWTH', 'AGENCY']),
  interval: z.enum(['MONTHLY', 'ANNUAL']),
});

export const CriteriaTestInputSchema = z.object({
  url: HttpUrlSchema,
  successCriteria: SuccessCriteriaSchema,
});
