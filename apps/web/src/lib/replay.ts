// Everything the replay viewer shows for one run. Used by the page (first render) and by
// /api/runs/[runId] (live polling every 2 seconds while the run is in progress).
import { prisma, scoped, type TenantContext } from '@fl/db';
import { RUN_STATUS_LABELS, describeDevice, INPUT_MODE_LABELS, isRunFinished, type ActionResult, type FindingCategory, type FindingSource, type FindingStatus, type RunStatus, type Severity } from '@fl/shared';
import { signedMediaPath } from '@fl/shared/server';
import { asBox, asViewport } from '@/components/screenshot';
import { personaColor, personaTagline } from '@/lib/personas';
import type { DeviceProfile } from '@fl/shared';

export interface ReplayAction {
  type: string;
  text: string | null;
  key: string | null;
  direction: string | null;
  reason: string;
}

export interface ReplayStep {
  index: number;
  url: string;
  pageTitle: string | null;
  screenshotUrl: string | null;
  observation: string;
  thought: string;
  feeling: string;
  confusion: number;
  action: ReplayAction;
  summary: string;
  actionResult: ActionResult;
  actionError: string | null;
  consoleErrors: string[];
  failedRequests: { url: string; status: number; method: string; resourceType: string }[];
  targetBox: { x: number; y: number; width: number; height: number } | null;
  viewport: { width: number; height: number } | null;
  targetLabel: string | null;
  system: boolean;
}

export interface ReplayFinding {
  id: string;
  title: string;
  severity: Severity;
  category: FindingCategory;
  source: FindingSource;
  status: FindingStatus;
  stepIndex: number | null;
}

export interface ReplayPayload {
  run: {
    id: string;
    status: RunStatus;
    statusLabel: string;
    outcomeReason: string | null;
    errorMessage: string | null;
    stepsCount: number;
    durationMs: number | null;
    costUsd: number;
    avgConfusion: number | null;
    createdAt: string;
    startedAt: string | null;
    finishedAt: string | null;
    videoUrl: string | null;
    traceUrl: string | null;
    batchId: string;
    siteId: string;
    finished: boolean;
  };
  persona: { name: string; age: number; tagline: string; color: string; device: string; inputMode: string };
  journey: { name: string; goal: string };
  site: { name: string; baseUrl: string };
  steps: ReplayStep[];
  findings: ReplayFinding[];
}

const SECRET_FIELD = /pass(word|code|phrase)?|pwd|secret|card|cvc|cvv|security code/i;

function asAction(raw: unknown, targetLabel: string | null): { action: ReplayAction; system: boolean } {
  const a = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  let text = str(a.text);
  // Never show what was typed into password or card fields, even test values.
  if (text && a.type === 'type' && targetLabel && SECRET_FIELD.test(targetLabel)) text = '••••••••';
  return {
    action: { type: str(a.type) ?? 'unknown', text, key: str(a.key), direction: str(a.direction), reason: str(a.reason) ?? '' },
    system: a.system === true,
  };
}

export function describeAction(action: ReplayAction, label: string | null): string {
  const target = label ? `“${label}”` : 'an element';
  switch (action.type) {
    case 'click':
      return `Clicked ${target}`;
    case 'type':
      return `Typed “${action.text ?? ''}”${label ? ` into ${target}` : ''}`;
    case 'select':
      return `Chose “${action.text ?? ''}”${label ? ` in ${target}` : ''}`;
    case 'press_key':
      return `Pressed ${action.key ?? 'a key'}`;
    case 'scroll':
      return `Scrolled ${action.direction ?? 'down'}`;
    case 'navigate_back':
      return 'Went back';
    case 'wait':
      return 'Waited for the page';
    case 'goal_reached':
      return 'Said the goal was reached';
    case 'give_up':
      return 'Gave up';
    default:
      return action.type;
  }
}

function stringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function failedRequests(v: unknown): ReplayStep['failedRequests'] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({ url: String(x.url ?? ''), status: Number(x.status ?? 0), method: String(x.method ?? 'GET'), resourceType: String(x.resourceType ?? '') }));
}


export async function loadReplay(ctx: Pick<TenantContext, 'organizationId'>, runId: string): Promise<ReplayPayload | null> {
  const run = await prisma.run.findFirst({
    where: scoped(ctx, { id: runId }),
    include: { persona: true, journey: true, site: true, steps: { orderBy: { index: 'asc' } } },
  });
  if (!run) return null;
  const occurrences = await prisma.findingOccurrence.findMany({
    where: scoped(ctx, { runId: run.id }),
    include: { finding: true, step: { select: { index: true } } },
  });
  const device = run.persona.deviceProfile as unknown as DeviceProfile;

  return {
    run: {
      id: run.id,
      status: run.status,
      statusLabel: RUN_STATUS_LABELS[run.status],
      outcomeReason: run.outcomeReason,
      errorMessage: run.errorMessage,
      stepsCount: run.stepsCount,
      durationMs: run.durationMs,
      costUsd: run.costUsd,
      avgConfusion: run.avgConfusion,
      createdAt: run.createdAt.toISOString(),
      startedAt: run.startedAt?.toISOString() ?? null,
      finishedAt: run.finishedAt?.toISOString() ?? null,
      videoUrl: run.videoUrl ? signedMediaPath(run.videoUrl) : null,
      traceUrl: run.traceUrl ? signedMediaPath(run.traceUrl, { download: `trace-${run.id}.zip` }) : null,
      batchId: run.batchId,
      siteId: run.siteId,
      finished: isRunFinished(run.status),
    },
    persona: {
      name: run.persona.name,
      age: run.persona.age,
      tagline: personaTagline(run.persona),
      color: personaColor(run.persona),
      device: device?.viewport ? describeDevice({ deviceProfile: device, zoomPercent: run.persona.zoomPercent }) : '',
      inputMode: INPUT_MODE_LABELS[run.persona.inputMode],
    },
    journey: { name: run.journey.name, goal: run.journey.goal },
    site: { name: run.site.name, baseUrl: run.site.baseUrl },
    steps: run.steps.map((s) => {
      const { action, system } = asAction(s.action, s.targetLabel);
      return {
        index: s.index,
        url: s.url,
        pageTitle: s.pageTitle,
        screenshotUrl: s.screenshotUrl ? signedMediaPath(s.screenshotUrl) : null,
        observation: s.observation,
        thought: s.thought,
        feeling: s.feeling,
        confusion: s.confusion,
        action,
        summary: describeAction(action, s.targetLabel),
        actionResult: s.actionResult,
        actionError: s.actionError,
        consoleErrors: stringArray(s.consoleErrors),
        failedRequests: failedRequests(s.failedRequests),
        targetBox: asBox(s.targetBox),
        viewport: asViewport(s.viewport),
        targetLabel: s.targetLabel,
        system,
      };
    }),
    findings: occurrences.map((o) => ({
      id: o.finding.id,
      title: o.finding.title,
      severity: o.finding.severity,
      category: o.finding.category,
      source: o.finding.source,
      status: o.finding.status,
      stepIndex: o.step?.index ?? null,
    })),
  };
}
