// Scripted provider for tests and the demo seed (LLM_PROVIDER=replay). A policy function
// decides each step from the structured page context; targets are matched by role/name,
// so scripts keep working when element numbers change.
import type { AgentActionType, Feeling, FindingCategory, Severity } from '@fl/shared';
import type { ElementInfo } from '../types';
import {
  LlmNotConfiguredError,
  ZERO_USAGE,
  type DecisionRequest,
  type DecisionResponse,
  type JsonRequest,
  type LlmCallResult,
  type LlmProvider,
  type TextRequest,
} from './types';

export interface ElementQuery {
  /** Accessible name: exact (case-insensitive) string or a RegExp. */
  name?: string | RegExp;
  role?: string | string[];
  inputType?: string;
  href?: string | RegExp;
  /** Prefer elements in header/nav/footer (true) or in the page body (false). */
  inChrome?: boolean;
}

export interface PolicyContext {
  stepIndex: number;
  url: string;
  path: string;
  elements: ElementInfo[];
  visibleText: string;
  inputMode: string;
  personaSlug: string;
  journeyKey: string | null;
  focusedElementId: number | null;
  focusVisible: boolean | null;
  identity: DecisionRequest['context']['identity'];
  history: DecisionRequest['context']['history'];
  /** Feedback lines from the engine (blocked links, failed actions), from the step message. */
  feedback: string[];
  /** The persona system prompt (lists saved test accounts as username + password placeholder). */
  systemPrompt: string;
}

export interface PolicyFinding {
  category: FindingCategory;
  severity: Severity;
  title: string;
  description: string;
  suggestedFix: string;
  element?: ElementQuery;
}

export interface PolicyDecision {
  observation: string;
  thought: string;
  feeling: Feeling;
  confusion: number;
  action: {
    type: AgentActionType;
    target?: ElementQuery;
    text?: string;
    key?: string;
    direction?: 'up' | 'down';
    reason: string;
  };
  findings?: PolicyFinding[];
}

export type DecisionPolicy = (ctx: PolicyContext) => PolicyDecision;

function matches(value: string, pattern: string | RegExp): boolean {
  return typeof pattern === 'string' ? value.trim().toLowerCase() === pattern.trim().toLowerCase() : pattern.test(value);
}

export function findElement(elements: ElementInfo[], q: ElementQuery): ElementInfo | undefined {
  const roles = q.role ? (Array.isArray(q.role) ? q.role : [q.role]) : null;
  const candidates = elements.filter(
    (e) =>
      !e.disabled &&
      (!roles || roles.includes(e.role)) &&
      (q.name === undefined || matches(e.name, q.name)) &&
      (q.inputType === undefined || e.inputType === q.inputType) &&
      (q.href === undefined || (e.href !== null && matches(e.href, q.href))) &&
      (q.inChrome === undefined || e.inChrome === q.inChrome),
  );
  return candidates.find((e) => e.inView) ?? candidates[0];
}

/** The "WHAT JUST HAPPENED" lines of the step message, plus the retry correction if any. */
function feedbackLines(req: DecisionRequest): string[] {
  const text = req.content.find((c) => c.type === 'text');
  const lines: string[] = [];
  if (text && text.type === 'text') {
    const block = /WHAT JUST HAPPENED\n([\s\S]*?)(\n\n|$)/.exec(text.text);
    if (block?.[1]) lines.push(...block[1].split('\n').map((l) => l.replace(/^- /, '').trim()).filter(Boolean));
  }
  if (req.correction) lines.push(req.correction);
  return lines;
}

export interface ReplayOptions {
  policy: DecisionPolicy;
  /** Optional responder for FAST_MODEL JSON tasks; without it they report "not configured" and callers fall back. */
  json?: (req: JsonRequest) => unknown;
  text?: (req: TextRequest) => string;
}

export class ReplayProvider implements LlmProvider {
  readonly name = 'replay' as const;
  constructor(private readonly options: ReplayOptions) {}

  async decide(req: DecisionRequest): Promise<LlmCallResult<DecisionResponse>> {
    const ctx = req.context;
    let path = ctx.url;
    try {
      path = new URL(ctx.url).pathname;
    } catch {
      // keep url
    }
    const decision = this.options.policy({
      stepIndex: req.stepIndex,
      url: ctx.url,
      path,
      elements: ctx.elements,
      visibleText: ctx.visibleText,
      inputMode: ctx.inputMode,
      personaSlug: ctx.personaSlug,
      journeyKey: ctx.journeyKey,
      focusedElementId: ctx.focusedElementId,
      focusVisible: ctx.focusVisible,
      identity: ctx.identity,
      history: ctx.history,
      feedback: feedbackLines(req),
      systemPrompt: req.systemPrompt,
    });

    let targetId: number | undefined;
    let action = decision.action;
    if (action.target) {
      const el = findElement(ctx.elements, action.target);
      if (el) targetId = el.id;
      else {
        action = { type: 'give_up', reason: `Scripted target not found: ${JSON.stringify(action.target, (_k, v) => (v instanceof RegExp ? v.toString() : v))}` };
      }
    }

    const toolInput = {
      observation: decision.observation,
      thought: action.type === 'give_up' && decision.action.type !== 'give_up' ? "I can't find what I'm looking for." : decision.thought,
      feeling: decision.feeling,
      confusion: decision.confusion,
      action: {
        type: action.type,
        ...(targetId !== undefined ? { targetId } : {}),
        ...(action.text !== undefined ? { text: action.text } : {}),
        ...(action.key !== undefined ? { key: action.key } : {}),
        ...(action.direction !== undefined ? { direction: action.direction } : {}),
        reason: action.reason,
      },
      findings: (decision.findings ?? []).map((f) => {
        const el = f.element ? findElement(ctx.elements, f.element) : undefined;
        return {
          category: f.category,
          severity: f.severity,
          title: f.title,
          description: f.description,
          suggestedFix: f.suggestedFix,
          ...(el ? { elementId: el.id } : {}),
        };
      }),
    };
    return {
      value: { toolInput, text: '', stopReason: 'tool_use', refused: false },
      model: 'replay',
      usage: ZERO_USAGE,
      costUsd: 0,
    };
  }

  async json(req: JsonRequest): Promise<LlmCallResult<unknown>> {
    if (!this.options.json) throw new LlmNotConfiguredError(`Replay provider has no response for "${req.purpose}".`);
    return { value: this.options.json(req), model: 'replay', usage: ZERO_USAGE, costUsd: 0 };
  }

  async text(req: TextRequest): Promise<LlmCallResult<string>> {
    if (!this.options.text) throw new LlmNotConfiguredError(`Replay provider has no response for "${req.purpose}".`);
    return { value: this.options.text(req), model: 'replay', usage: ZERO_USAGE, costUsd: 0 };
  }
}
