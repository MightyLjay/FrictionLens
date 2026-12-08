// The agent engine (sections 5.1-5.7): one persona, one journey, one real browser.
//
// Each step: settle → automatic checks → label elements → success rules → screenshot →
// model decision (validated, one retry) → execute → record the step → stop conditions.
import {
  AgentDecisionSchema,
  average,
  describeCriteria,
  displayPath,
  elementSelectors,
  evaluateCriteria,
  hostOf,
  normalizeKey,
  truncate,
  type AgentAction,
  type AgentDecision,
  type PageSnapshot,
} from '@fl/shared';
import { normalizePath } from '@fl/shared/server';
import type { Page } from 'playwright';
import { elementLabel, evalScript, executeAction, type ActionOutcome } from './browser/executor';
import { COLLECT_SCRIPT, type CollectResult, type FocusInfo } from './browser/page-scripts';
import { captureScreenshot, type Screenshot } from './browser/screenshot';
import { BrowserSession, type SessionEvents } from './browser/session';
import {
  blockedFinding,
  costFindings,
  createCheckState,
  focusFindings,
  networkFindings,
  runPageChecks,
  vagueErrorFindings,
  type CheckState,
} from './checks';
import { buildIdentityBundle, containsSecretPlaceholder, type IdentityBundle } from './identity';
import { LlmNotConfiguredError, type LlmProvider } from './llm/types';
import { mergeAiFindings } from './merge';
import { buildStepMessage, buildSystemPrompt, type HistoryLine } from './prompt';
import type { ElementInfo, EngineSink, RawFinding, RunConfig, RunResult, RunStatusResult, StepRecord } from './types';

const MAX_ELEMENTS = 120;
const HISTORY_STEPS = 6;
const LOOP_LIMIT = 3;
const FALSE_GOAL_LIMIT = 3;
const MAX_CONSECUTIVE_FAILURES = 3;
const HARD_STEP_CAP = 60;

export interface EngineDeps {
  llm: LlmProvider;
  sink: EngineSink;
  log?: (message: string, data?: Record<string, unknown>) => void;
}

interface Outcome {
  status: RunStatusResult;
  reason: string;
  error?: string;
  infrastructure?: boolean;
}

type Decision = { ok: true; value: AgentDecision } | { ok: false; error: string; refused: boolean };

interface Timings {
  t0: number;
  tSettle: number;
  tChecks: number;
  tLlmStart: number;
  tLlm: number;
  tAction: number;
}

interface StepInput {
  stepIndex: number;
  collected: CollectResult;
  shot: Screenshot;
  events: SessionEvents;
  observation: string;
  thought: string;
  feeling: AgentDecision['feeling'];
  confusion: number;
  action: AgentAction;
  outcome: ActionOutcome;
  timings: Timings;
  cost: { tokensIn: number; tokensOut: number; costUsd: number };
  system?: boolean;
}

const DOC_TIMING_SCRIPT = `() => {
  const n = performance.getEntriesByType('navigation')[0];
  return { origin: Math.round(performance.timeOrigin), dcl: n ? Math.round(n.domContentLoadedEventEnd) : 0, now: Math.round(performance.now()) };
}`;

function firstLine(err: unknown): string {
  const message = (err as Error)?.message ?? String(err);
  return message.split('\n')[0] ?? message;
}

/** Errors in our own infrastructure (browser crash, provider outage) are retried once by the worker. */
export function isInfrastructureError(err: unknown): boolean {
  const e = err as { status?: number; name?: string; message?: string };
  if (typeof e?.status === 'number') return e.status === 408 || e.status === 429 || e.status >= 500;
  if (e?.name === 'APIConnectionError' || e?.name === 'APIConnectionTimeoutError') return true;
  return /Target (page, context or browser )?(has been )?closed|Browser has been closed|browser has disconnected|Protocol error|page crashed|ECONNRESET/i.test(
    e?.message ?? String(err),
  );
}

export function isNotConfiguredError(err: unknown): boolean {
  if (err instanceof LlmNotConfiguredError) return true;
  const e = err as { status?: number; message?: string };
  if (e?.status === 401 || e?.status === 403) return true;
  return /could not resolve authentication|authentication method|no credentials/i.test(e?.message ?? '');
}

export async function runAgent(config: RunConfig, deps: EngineDeps): Promise<RunResult> {
  return new AgentRun(config, deps).run();
}

class AgentRun {
  private readonly steps: StepRecord[] = [];
  private readonly findings: RawFinding[] = [];
  private readonly pagesVisited: string[] = [];
  private readonly loopCounts = new Map<string, number>();
  private readonly checkState: CheckState = createCheckState();
  private readonly identity: IdentityBundle;
  private readonly systemPrompt: string;
  private feedback: string[] = [];
  private tokensIn = 0;
  private tokensOut = 0;
  private costUsd = 0;
  private patienceUsed = 0;
  private falseGoalClaims = 0;
  private consecutiveFailures = 0;
  private lastFocus: FocusInfo | null = null;
  private lastDocument = 0;
  private startedAt = Date.now();
  private aiFindingCount = 0;

  constructor(
    private readonly config: RunConfig,
    private readonly deps: EngineDeps,
  ) {
    const allowTestCard = config.site.environment === 'STAGING' && !config.journey.stopBeforePayment;
    this.identity = buildIdentityBundle({
      runId: config.runId,
      country: config.site.country,
      emailDomain: config.testEmailDomain,
      credentials: config.credentials,
      allowTestCard,
    });
    this.systemPrompt = buildSystemPrompt({
      persona: config.persona,
      journey: config.journey,
      identityDescription: this.identity.description,
      extraInstructions: this.identity.extraInstructions,
    });
  }

  private log(message: string, data?: Record<string, unknown>) {
    this.deps.log?.(message, { runId: this.config.runId, ...data });
  }

  async run(): Promise<RunResult> {
    this.startedAt = Date.now();
    await this.deps.sink.runStarted({ startedAt: new Date(this.startedAt) });
    const { journey, credentials } = this.config;

    if (journey.needsCredentials && !credentials.some((c) => c.kind === 'ACCOUNT')) {
      return this.finish(
        {
          status: 'BLOCKED',
          reason: 'This journey logs in, but no test login is saved for this site. Add one under Settings → Test credentials.',
        },
        null,
      );
    }

    let session: BrowserSession | null = null;
    let outcome: Outcome;
    try {
      session = await BrowserSession.open(this.config);
      outcome = (await this.openStartPage(session)) ?? (await this.loop(session));
    } catch (err) {
      const message = (err as Error)?.message ?? String(err);
      this.log('run crashed', { error: message });
      if (isNotConfiguredError(err)) {
        outcome = { status: 'ERROR', reason: new LlmNotConfiguredError().message, error: truncate(message, 2000) };
      } else {
        outcome = {
          status: 'ERROR',
          reason: 'The test stopped because of an internal error.',
          error: truncate(message, 2000),
          infrastructure: isInfrastructureError(err) || !session,
        };
      }
    }
    return this.finish(outcome, session);
  }

  /** Opens the journey's start page. Returns an outcome only when the run cannot go on. */
  private async openStartPage(session: BrowserSession): Promise<Outcome | null> {
    try {
      await session.gotoStart();
      return null;
    } catch (err) {
      const message = firstLine(err);
      if (/ERR_BLOCKED_BY_CLIENT/i.test(message)) {
        return {
          status: 'ERROR',
          reason: 'The start page is outside the verified site, or its address points to a private network.',
          error: message,
        };
      }
      if (/net::ERR_(?!ABORTED)|NS_ERROR/i.test(message)) {
        return { status: 'ERROR', reason: `Could not open the start page (${truncate(message, 160)}).`, error: message, infrastructure: true };
      }
      if (isInfrastructureError(err)) throw err;
      // A timeout: carry on with whatever loaded, as a visitor on a slow connection would.
      this.log('start page slow', { error: message });
      return null;
    }
  }

  private async finish(outcome: Outcome, session: BrowserSession | null): Promise<RunResult> {
    let files: { videoPath: string | null; tracePath: string | null } = { videoPath: null, tracePath: null };
    if (session) files = await session.close().catch(() => files);

    const automatic = this.findings.filter((f) => f.source === 'AUTOMATIC');
    let ai = this.findings.filter((f) => f.source === 'AI');
    if (ai.length > 1) {
      const merged = await mergeAiFindings(this.deps.llm, ai, {
        persona: `${this.config.persona.name}, ${this.config.persona.age}: ${this.config.persona.summary}`,
        goal: this.config.journey.goal,
      });
      ai = merged.findings;
      if (merged.usage) {
        this.tokensIn += merged.usage.inputTokens + (merged.usage.cacheReadTokens ?? 0) + (merged.usage.cacheWriteTokens ?? 0);
        this.tokensOut += merged.usage.outputTokens;
      }
      this.costUsd += merged.costUsd;
    }

    const confusions = this.steps.filter((s) => !s.system).map((s) => s.confusion);
    const avg = average(confusions);
    return {
      status: outcome.status,
      outcomeReason: truncate(outcome.reason, 1000),
      errorMessage: outcome.error ?? null,
      steps: this.steps,
      findings: [...ai, ...automatic],
      pagesVisited: this.pagesVisited,
      durationMs: Date.now() - this.startedAt,
      tokensIn: this.tokensIn,
      tokensOut: this.tokensOut,
      costUsd: Math.round(this.costUsd * 1e6) / 1e6,
      avgConfusion: avg === null ? null : Math.round(avg * 10) / 10,
      maxConfusion: confusions.length ? Math.max(...confusions) : null,
      videoPath: files.videoPath,
      tracePath: files.tracePath,
      infrastructureError: !!outcome.infrastructure,
    };
  }

  private trackPage(url: string) {
    if (!url || url === 'about:blank') return;
    const key = `${hostOf(url)}${normalizePath(url)}`;
    if (!this.pagesVisited.includes(key)) this.pagesVisited.push(key);
  }

  /** Load time of the current document if it is new since the last step, otherwise 0. */
  private async newDocumentLoadMs(page: Page): Promise<number> {
    try {
      const t = await evalScript<{ origin: number; dcl: number; now: number }>(page, DOC_TIMING_SCRIPT);
      if (t.origin === this.lastDocument) return 0;
      this.lastDocument = t.origin;
      return t.dcl > 0 ? t.dcl : t.now;
    } catch {
      return 0;
    }
  }

  private async loop(session: BrowserSession): Promise<Outcome> {
    const { persona, journey, limits } = this.config;
    const keyboardOnly = persona.inputMode === 'KEYBOARD_ONLY';
    const maxSteps = Math.max(3, Math.min(journey.maxSteps, HARD_STEP_CAP));

    for (let stepIndex = 0; ; stepIndex++) {
      if (await this.deps.sink.isCanceled()) return { status: 'CANCELED', reason: 'Canceled.' };
      if (Date.now() - this.startedAt > limits.maxMinutes * 60_000) {
        return { status: 'ERROR', reason: `Stopped: the ${limits.maxMinutes}-minute time limit per run was reached.` };
      }
      if (this.costUsd >= limits.maxCostUsd) {
        return { status: 'ERROR', reason: `Stopped: the cost limit of $${limits.maxCostUsd.toFixed(2)} per run was reached.` };
      }
      if (stepIndex >= maxSteps) {
        return { status: 'ABANDONED', reason: `Reached the limit of ${maxSteps} steps without finishing the goal.` };
      }

      const t0 = Date.now();
      await session.settle();
      const tSettle = Date.now();
      const page = session.page;
      const url = page.url();
      this.trackPage(url);
      const loadMs = await this.newDocumentLoadMs(page);

      const events = session.drainEvents();
      for (const blocked of events.blockedNavigations) {
        this.feedback.push(`That link leads to ${hostOf(blocked)}, which is outside the site being tested, so the browser stayed on this page.`);
      }
      for (const popup of events.blockedPopups) {
        this.feedback.push(`A new tab tried to open ${hostOf(popup)}, outside the site being tested, and was closed.`);
      }

      const ctx = { url, stepIndex, state: this.checkState };
      const isFirstPage = this.checkState.checkedPages.size === 0;
      this.findings.push(...networkFindings(events, { ...ctx, scope: session.scope }));
      this.findings.push(
        ...(await runPageChecks(page, { ...ctx, persona, site: this.config.site, isFirstPage, events }).catch(() => [])),
      );
      const collected = await this.collect(page);
      this.findings.push(...costFindings(collected.visibleText, ctx));
      this.findings.push(...(await vagueErrorFindings(page, ctx)));
      const tChecks = Date.now();

      if (collected.captcha.detected) {
        const reason = collected.captcha.reason ?? 'bot check';
        this.findings.push(blockedFinding(reason, ctx));
        const shot = await captureScreenshot(page);
        await this.recordSystemStep(stepIndex, collected, shot, events, 'give_up', `Stopped by a ${reason}. FrictionLens never solves CAPTCHAs.`, t0);
        return { status: 'BLOCKED', reason: `Blocked by a ${reason}. Allowlist FrictionLens (Settings → Allowlist) to test this journey.` };
      }

      const snapshot = await this.pageSnapshot(page, collected);
      const criteria = evaluateCriteria(journey.successCriteria, snapshot);
      if (criteria.met && criteria.matched) {
        const shot = await captureScreenshot(page);
        const described = describeCriteria([criteria.matched]);
        await this.recordSystemStep(stepIndex, collected, shot, events, 'goal_reached', `Success rule matched: ${described}.`, t0);
        return { status: 'COMPLETED', reason: `Reached the goal: ${described}.` };
      }

      const shot = await captureScreenshot(page);
      const message = buildStepMessage({
        stepNumber: stepIndex + 1,
        maxSteps,
        url,
        title: collected.title,
        elements: collected.elements,
        omittedElements: collected.omitted,
        history: this.historyLines(),
        feedback: this.feedback,
        keyboardOnly,
        focusLine: keyboardOnly ? this.focusLine() : null,
      });
      this.feedback = [];

      const tLlmStart = Date.now();
      const before = { tokensIn: this.tokensIn, tokensOut: this.tokensOut, costUsd: this.costUsd };
      const decision = await this.decide(stepIndex, message, shot, collected, url);
      const tLlm = Date.now();
      const cost = {
        tokensIn: this.tokensIn - before.tokensIn,
        tokensOut: this.tokensOut - before.tokensOut,
        costUsd: this.costUsd - before.costUsd,
      };
      const base = { stepIndex, collected, shot, events, cost };
      const timings = (tAction = Date.now()): Timings => ({ t0, tSettle, tChecks, tLlmStart, tLlm, tAction });

      if (!decision.ok) {
        this.consecutiveFailures += 1;
        await this.recordStep({
          ...base,
          observation: 'The AI model did not return a usable decision for this step.',
          thought: '',
          feeling: 'unsure',
          confusion: 0,
          action: { type: 'wait', reason: truncate(decision.error, 600) },
          outcome: { ...okOutcome(), result: 'FAILED', error: decision.error },
          timings: timings(),
          system: true,
        });
        if (decision.refused) return { status: 'ERROR', reason: 'The AI model declined to continue this test.', error: decision.error };
        if (this.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          return { status: 'ERROR', reason: 'The AI model returned unusable answers several times in a row.', error: decision.error };
        }
        continue;
      }
      this.consecutiveFailures = 0;
      const d = decision.value;
      this.findings.push(...d.findings.map((f, i) => this.toRawFinding(f, i, collected, url, stepIndex, d.thought)));
      const decided = { ...base, observation: d.observation, thought: d.thought, feeling: d.feeling, confusion: d.confusion, action: d.action };

      if (d.action.type === 'give_up') {
        await this.recordStep({ ...decided, outcome: okOutcome(), timings: timings() });
        const loginWall =
          collected.hasPasswordField &&
          journey.templateKey !== 'sign-up' &&
          !this.config.credentials.some((c) => c.kind === 'ACCOUNT');
        if (loginWall) {
          return {
            status: 'BLOCKED',
            reason: `Stopped at a login wall: "${truncate(d.thought, 300)}" Save a test login for this site under Settings → Test credentials.`,
          };
        }
        return { status: 'ABANDONED', reason: d.thought };
      }

      if (d.action.type === 'goal_reached') {
        const check = evaluateCriteria(journey.successCriteria, await this.pageSnapshot(page, collected));
        if (check.met && check.matched) {
          await this.recordStep({ ...decided, outcome: okOutcome(), timings: timings() });
          return { status: 'COMPLETED', reason: `Reached the goal: ${describeCriteria([check.matched])}.` };
        }
        this.falseGoalClaims += 1;
        const note = `You chose goal_reached, but the goal is not reached yet. It is reached when ${describeCriteria(journey.successCriteria)}.`;
        await this.recordStep({ ...decided, outcome: { ...okOutcome(), result: 'NO_EFFECT', error: note }, timings: timings() });
        if (this.falseGoalClaims >= FALSE_GOAL_LIMIT) {
          return { status: 'ABANDONED', reason: `Believed the goal was done when it was not: "${truncate(d.thought, 300)}"` };
        }
        this.feedback.push(note);
        continue;
      }

      // Loop detection: the same action on the same page, with the same focus or scroll position, three times.
      const signature = this.actionSignature(url, d.action, collected);
      const seen = (this.loopCounts.get(signature) ?? 0) + 1;
      this.loopCounts.set(signature, seen);
      if (seen >= LOOP_LIMIT) {
        await this.recordStep({
          ...decided,
          outcome: { ...okOutcome(), result: 'NO_EFFECT', error: 'Stopped: the same action on the same page for the third time.' },
          timings: timings(),
        });
        this.findings.push(this.loopFinding(d, collected, url, stepIndex));
        return { status: 'ABANDONED', reason: `Got stuck in a loop: "${truncate(d.thought, 300)}"` };
      }

      const outcome = await executeAction(d.action, {
        session,
        elements: collected.elements,
        keyboardOnly,
        touch: persona.deviceProfile.hasTouch,
        secrets: this.identity.secrets,
        paymentAllowed: this.config.site.environment === 'STAGING' && !journey.stopBeforePayment,
        viewportHeight: collected.viewport.height,
      });
      if (outcome.focus) {
        this.lastFocus = outcome.focus;
        if (keyboardOnly) this.findings.push(...focusFindings(outcome.focus, { url, stepIndex, state: this.checkState }));
      }
      this.feedback.push(...outcome.feedback);
      await this.recordStep({ ...decided, outcome, timings: timings() });

      this.patienceUsed += frictionCost(d.confusion, outcome.result, loadMs);
      if (this.patienceUsed >= persona.patience) {
        return { status: 'ABANDONED', reason: `Ran out of patience: "${truncate(d.thought, 300)}"` };
      }
    }
  }

  private loopFinding(d: AgentDecision, collected: CollectResult, url: string, stepIndex: number): RawFinding {
    const target = d.action.targetId != null ? collected.elements.find((e) => e.id === d.action.targetId) : undefined;
    this.checkState.counter += 1;
    return {
      localId: `a${this.checkState.counter}`,
      source: 'AUTOMATIC',
      category: 'DEAD_END',
      severity: 'HIGH',
      title: `Stuck in a loop on ${truncate(displayPath(url), 60)}`,
      description: `${this.config.persona.name} repeated the same action (${summarizeAction(d.action, target ? elementLabel(target) : null)}) three times on this page without getting closer to the goal.`,
      suggestedFix: 'Make the next step obvious on this page: a clear primary button, visible feedback after each action, and an error message when something fails.',
      pageUrl: url,
      stepIndex,
      ruleId: 'loop',
      target: `${normalizePath(url)}:${d.action.type}:${target?.name ?? ''}`,
      element: target ? { role: target.role, name: target.name } : null,
      evidence: { quote: d.thought, stepIndex, personaSlug: this.config.persona.slug },
    };
  }

  private async collect(page: Page): Promise<CollectResult> {
    try {
      return await evalScript<CollectResult>(page, COLLECT_SCRIPT, { max: MAX_ELEMENTS });
    } catch (err) {
      if (isInfrastructureError(err)) throw err;
      // Usually a navigation in progress: wait for the new document and try once more.
      await page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => undefined);
      try {
        return await evalScript<CollectResult>(page, COLLECT_SCRIPT, { max: MAX_ELEMENTS });
      } catch (retryErr) {
        if (isInfrastructureError(retryErr)) throw retryErr;
        const viewport = page.viewportSize() ?? this.config.persona.deviceProfile.viewport;
        return {
          url: page.url(),
          title: '',
          viewport,
          scroll: { x: 0, y: 0, height: viewport.height, width: viewport.width },
          elements: [],
          omitted: 0,
          focusedId: null,
          visibleText: '',
          hasPasswordField: false,
          payment: { visible: false, reason: null },
          captcha: { detected: false, reason: null },
          mutations: 0,
        };
      }
    }
  }

  private async pageSnapshot(page: Page, collected: CollectResult): Promise<PageSnapshot> {
    const visibleSelectors: Record<string, boolean> = {};
    for (const selector of elementSelectors(this.config.journey.successCriteria)) {
      try {
        visibleSelectors[selector] = await page.locator(selector).first().isVisible();
      } catch {
        visibleSelectors[selector] = false;
      }
    }
    let visibleText = collected.visibleText;
    try {
      visibleText = (await page.evaluate('document.body ? document.body.innerText : ""')) as string;
    } catch {
      // keep the collected text
    }
    return { url: page.url(), visibleText, visibleSelectors };
  }

  private focusLine(): string {
    const f = this.lastFocus;
    if (!f || f.hasIndicator === null) return 'Keyboard focus: nothing on the page is highlighted yet. Press Tab to start moving through the page.';
    if (!f.hasIndicator) return 'Keyboard focus: you cannot see which element has keyboard focus. Nothing on the screen looks highlighted.';
    if (!f.inView) return 'Keyboard focus: the highlighted element is outside the visible part of the page.';
    return `Keyboard focus: you can see a focus outline on ${f.id != null ? `[${f.id}] ` : ''}${f.tag ?? 'an element'}${f.name ? ` "${truncate(f.name, 60)}"` : ''}.`;
  }

  private historyLines(): HistoryLine[] {
    return this.steps.slice(-HISTORY_STEPS).map((s) => ({
      index: s.index,
      path: displayPath(s.url),
      summary: s.system ? s.observation : summarizeAction(s.action, s.targetLabel),
      thought: s.thought,
      result:
        s.actionResult === 'OK'
          ? 'worked'
          : s.actionResult === 'NO_EFFECT'
            ? `no effect${s.actionError ? `: ${s.actionError}` : ''}`
            : `failed${s.actionError ? `: ${s.actionError}` : ''}`,
    }));
  }

  private async decide(stepIndex: number, message: string, shot: Screenshot, collected: CollectResult, url: string): Promise<Decision> {
    const { persona, journey } = this.config;
    let correction: string | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.deps.llm.decide({
        runId: this.config.runId,
        stepIndex,
        systemPrompt: this.systemPrompt,
        content: [
          { type: 'image', mediaType: 'image/jpeg', base64: shot.jpeg.toString('base64') },
          { type: 'text', text: message },
        ],
        correction,
        context: {
          personaSlug: persona.slug,
          journeyKey: journey.templateKey,
          url,
          elements: collected.elements,
          visibleText: collected.visibleText,
          inputMode: persona.inputMode,
          focusedElementId: collected.focusedId,
          focusVisible: this.lastFocus ? this.lastFocus.hasIndicator : null,
          identity: this.identity.identity,
          history: this.steps.map((s) => ({ url: s.url, actionType: s.action.type, targetName: s.targetLabel })),
        },
      });
      const usage = res.usage;
      this.tokensIn += usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
      this.tokensOut += usage.outputTokens;
      this.costUsd += res.costUsd;

      if (res.value.refused) return { ok: false, error: 'The AI model declined this step.', refused: true };
      if (res.value.toolInput == null) {
        correction = 'You did not call the take_action tool. Call take_action exactly once with your decision.';
        continue;
      }
      const parsed = AgentDecisionSchema.safeParse(res.value.toolInput);
      if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
        correction = `Your last answer could not be used (${truncate(issues, 400)}). Call take_action again with valid values.`;
        continue;
      }
      const problem = this.semanticProblem(parsed.data, collected.elements);
      if (problem) {
        correction = `Your last answer could not be used: ${problem} Call take_action again.`;
        continue;
      }
      return { ok: true, value: parsed.data };
    }
    return { ok: false, error: correction ?? 'Unusable answer from the AI model.', refused: false };
  }

  private semanticProblem(d: AgentDecision, elements: ElementInfo[]): string | null {
    if (this.config.persona.inputMode === 'KEYBOARD_ONLY') return null;
    const needsTarget = d.action.type === 'click' || d.action.type === 'select' || d.action.type === 'type';
    if (!needsTarget) return null;
    if (d.action.targetId == null) return `"${d.action.type}" needs a targetId from the element list.`;
    if (!elements.some((e) => e.id === d.action.targetId)) return `There is no element [${d.action.targetId}] in the element list.`;
    return null;
  }

  private toRawFinding(
    f: AgentDecision['findings'][number],
    i: number,
    collected: CollectResult,
    url: string,
    stepIndex: number,
    thought: string,
  ): RawFinding {
    const el = f.elementId != null ? collected.elements.find((e) => e.id === f.elementId) : undefined;
    this.aiFindingCount += 1;
    return {
      localId: `s${stepIndex}f${i}n${this.aiFindingCount}`,
      source: 'AI',
      category: f.category,
      severity: f.severity,
      title: f.title,
      description: f.description,
      suggestedFix: f.suggestedFix,
      pageUrl: url,
      stepIndex,
      element: el ? { role: el.role, name: el.name } : null,
      evidence: { quote: thought, stepIndex, personaSlug: this.config.persona.slug, selector: el ? elementLabel(el) : undefined },
    };
  }

  private actionSignature(url: string, action: AgentAction, collected: CollectResult): string {
    const target = action.targetId != null ? collected.elements.find((e) => e.id === action.targetId) : undefined;
    let detail = target ? `${target.role}:${target.name}` : '';
    // Moving focus is how keyboard users get around; it only loops when focus is stuck on the same element.
    if (action.type === 'press_key') detail = `${normalizeKey(action.key ?? '')}@${collected.focusedId ?? 'none'}`;
    if (action.type === 'scroll') detail = `${action.direction ?? 'down'}@${collected.scroll.y}`;
    if (action.type === 'type') detail += `=${action.text ?? ''}`;
    return `${normalizePath(url)}|${action.type}|${detail}`;
  }

  private async recordSystemStep(
    stepIndex: number,
    collected: CollectResult,
    shot: Screenshot,
    events: SessionEvents,
    type: 'goal_reached' | 'give_up',
    observation: string,
    t0: number,
  ) {
    const now = Date.now();
    await this.recordStep({
      stepIndex,
      collected,
      shot,
      events,
      observation,
      thought: '',
      feeling: type === 'goal_reached' ? 'pleased' : 'frustrated',
      confusion: 0,
      action: { type, reason: truncate(observation, 600) },
      outcome: okOutcome(),
      timings: { t0, tSettle: now, tChecks: now, tLlmStart: now, tLlm: now, tAction: now },
      cost: { tokensIn: 0, tokensOut: 0, costUsd: 0 },
      system: true,
    });
  }

  private async recordStep(input: StepInput) {
    const { collected, outcome, timings } = input;
    const target = input.action.targetId != null ? collected.elements.find((e) => e.id === input.action.targetId) : undefined;
    const action: AgentAction = { ...input.action };
    // Never store real secrets: typed text keeps its {{PLACEHOLDERS}}; anything else typed into a password field is masked.
    if (action.text && target?.inputType === 'password' && !containsSecretPlaceholder(action.text)) action.text = '••••••••';
    const step: StepRecord = {
      index: input.stepIndex,
      url: collected.url,
      pageTitle: collected.title,
      observation: input.observation,
      thought: input.thought,
      feeling: input.feeling,
      confusion: input.confusion,
      action,
      actionResult: outcome.result,
      actionError: outcome.error,
      consoleErrors: input.events.consoleErrors.slice(0, 50),
      failedRequests: input.events.failedRequests.slice(0, 50),
      timingsMs: {
        settle: timings.tSettle - timings.t0,
        checks: timings.tChecks - timings.tSettle,
        llm: timings.tLlm - timings.tLlmStart,
        action: timings.tAction - timings.tLlm,
        total: timings.tAction - timings.t0,
      },
      tokensIn: input.cost.tokensIn,
      tokensOut: input.cost.tokensOut,
      costUsd: Math.round(input.cost.costUsd * 1e6) / 1e6,
      targetBox: outcome.targetBox ?? target?.bbox ?? null,
      targetLabel: outcome.targetLabel ?? (target ? elementLabel(target) : null),
      viewport: collected.viewport,
      system: !!input.system,
    };
    this.steps.push(step);
    await this.deps.sink.stepRecorded(step, input.shot.jpeg);
  }
}

function okOutcome(): ActionOutcome {
  return { result: 'OK', error: null, feedback: [], targetBox: null, targetLabel: null, navigated: false, focus: null };
}

export function summarizeAction(action: AgentAction, targetLabel: string | null): string {
  const t = targetLabel ?? (action.targetId != null ? `[${action.targetId}]` : '');
  switch (action.type) {
    case 'click':
      return `clicked ${t}`;
    case 'type':
      return `typed "${truncate(action.text ?? '', 40)}"${t ? ` into ${t}` : ''}`;
    case 'select':
      return `chose "${truncate(action.text ?? '', 40)}" in ${t}`;
    case 'press_key':
      return `pressed ${action.key ?? 'a key'}`;
    case 'scroll':
      return `scrolled ${action.direction ?? 'down'}`;
    case 'navigate_back':
      return 'went back to the previous page';
    case 'wait':
      return 'waited';
    case 'goal_reached':
      return 'said the goal was reached';
    case 'give_up':
      return 'gave up';
  }
}

/**
 * Friction points spent from the persona's patience budget on one step:
 * confusion 0-2 → 0, 3-5 → 1, 6-8 → 2, 9-10 → 3; +1 when the action failed or had no
 * effect; +1 for every started 4 s that a new page took to load beyond 3 s.
 */
export function frictionCost(confusion: number, result: ActionOutcome['result'], loadMs: number): number {
  let cost = confusion >= 9 ? 3 : confusion >= 6 ? 2 : confusion >= 3 ? 1 : 0;
  if (result !== 'OK') cost += 1;
  if (loadMs > 3000) cost += Math.ceil((loadMs - 3000) / 4000);
  return cost;
}
