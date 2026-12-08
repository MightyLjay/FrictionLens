// String enums mirrored from the Prisma schema so browser code never imports Prisma.
// Keep these lists in the same order as packages/db/prisma/schema.prisma.

export const PLANS = ['FREE', 'STARTER', 'GROWTH', 'AGENCY'] as const;
export type Plan = (typeof PLANS)[number];

export const ROLES = ['OWNER', 'ADMIN', 'MEMBER'] as const;
export type Role = (typeof ROLES)[number];

export const VERIFICATION_METHODS = ['DNS_TXT', 'META_TAG', 'FILE'] as const;
export type VerificationMethod = (typeof VERIFICATION_METHODS)[number];

export const SITE_ENVIRONMENTS = ['PRODUCTION', 'STAGING'] as const;
export type SiteEnvironment = (typeof SITE_ENVIRONMENTS)[number];

export const SITE_TYPES = ['ECOMMERCE', 'SAAS', 'OTHER'] as const;
export type SiteType = (typeof SITE_TYPES)[number];

export const NETWORK_PROFILES = ['NONE', 'FAST_4G', 'SLOW_3G'] as const;
export type NetworkProfile = (typeof NETWORK_PROFILES)[number];

export const INPUT_MODES = ['MOUSE', 'KEYBOARD_ONLY', 'TOUCH'] as const;
export type InputMode = (typeof INPUT_MODES)[number];

export const BATCH_TRIGGERS = ['MANUAL', 'SCHEDULE', 'API', 'ONBOARDING'] as const;
export type BatchTrigger = (typeof BATCH_TRIGGERS)[number];

export const BATCH_STATUSES = ['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELED'] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export const RUN_STATUSES = ['QUEUED', 'RUNNING', 'COMPLETED', 'ABANDONED', 'BLOCKED', 'ERROR', 'CANCELED'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];
export const FINISHED_RUN_STATUSES: readonly RunStatus[] = ['COMPLETED', 'ABANDONED', 'BLOCKED', 'ERROR', 'CANCELED'];
export const isRunFinished = (s: RunStatus) => FINISHED_RUN_STATUSES.includes(s);

export const ACTION_RESULTS = ['OK', 'FAILED', 'NO_EFFECT'] as const;
export type ActionResult = (typeof ACTION_RESULTS)[number];

export const FINDING_CATEGORIES = [
  'BROKEN_FLOW',
  'DEAD_END',
  'CONFUSING_COPY',
  'MISSING_INFO',
  'TRUST_CONCERN',
  'ACCESSIBILITY',
  'MOBILE_LAYOUT',
  'PERFORMANCE',
  'FORM_VALIDATION',
  'JS_ERROR',
  'BROKEN_LINK',
  'LOCALIZATION',
  'UNEXPECTED_COST',
] as const;
export type FindingCategory = (typeof FINDING_CATEGORIES)[number];

export const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const FINDING_STATUSES = ['OPEN', 'RESOLVED', 'IGNORED'] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export const FINDING_SOURCES = ['AI', 'AUTOMATIC'] as const;
export type FindingSource = (typeof FINDING_SOURCES)[number];

export const SCHEDULE_TRIGGERS = ['CRON', 'DEPLOY'] as const;
export type ScheduleTrigger = (typeof SCHEDULE_TRIGGERS)[number];

export const CREDENTIAL_KINDS = ['ACCOUNT', 'TEST_CARD'] as const;
export type CredentialKind = (typeof CREDENTIAL_KINDS)[number];

export const WEBHOOK_EVENTS = ['batch.completed', 'finding.created', 'finding.regressed'] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** Lower rank = more severe. */
export const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export function compareSeverity(a: Severity, b: Severity): number {
  return SEVERITY_RANK[a] - SEVERITY_RANK[b];
}

/** True when `severity` is at least as severe as `min`. */
export function isAtOrAbove(severity: Severity, min: Severity): boolean {
  return SEVERITY_RANK[severity] <= SEVERITY_RANK[min];
}

export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  BROKEN_FLOW: 'Broken flow',
  DEAD_END: 'Dead end',
  CONFUSING_COPY: 'Confusing copy',
  MISSING_INFO: 'Missing information',
  TRUST_CONCERN: 'Trust concern',
  ACCESSIBILITY: 'Accessibility',
  MOBILE_LAYOUT: 'Mobile layout',
  PERFORMANCE: 'Performance',
  FORM_VALIDATION: 'Form validation',
  JS_ERROR: 'JavaScript error',
  BROKEN_LINK: 'Broken link',
  LOCALIZATION: 'Localization',
  UNEXPECTED_COST: 'Unexpected cost',
};

export const BATCH_TRIGGER_LABELS: Record<BatchTrigger, string> = {
  MANUAL: 'Started manually',
  SCHEDULE: 'Scheduled run',
  API: 'Started from the API',
  ONBOARDING: 'First test',
};

export const SEVERITY_LABELS: Record<Severity, string> ={ CRITICAL: 'Critical', HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' };

export const FINDING_STATUS_LABELS: Record<FindingStatus, string> = { OPEN: 'Open', RESOLVED: 'Resolved', IGNORED: 'Ignored' };

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  QUEUED: 'Queued',
  RUNNING: 'Running',
  COMPLETED: 'Completed',
  ABANDONED: 'Abandoned',
  BLOCKED: 'Blocked',
  ERROR: 'Error',
  CANCELED: 'Canceled',
};
