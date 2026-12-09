// Section 14: the agent engine end to end, with LLM_PROVIDER=replay against the demo shop
// (all planted flaws on). Each run drives a real Chromium; the replay policy stands in for the
// model, so the outcomes and findings are deterministic.
import { afterAll, describe, expect, inject, it } from 'vitest';
import { BrowserSession, closeBrowser, demoShopPolicy, ReplayProvider, runAgent } from '../src/index';
import { MemorySink, runConfig } from './helpers';

// The test identity (and so the sign-up email) derives from the run id, and the demo shop
// remembers accounts, so every run gets a fresh id.
async function run(persona: string, journey: string) {
  const sink = new MemorySink();
  const result = await runAgent(runConfig({ baseUrl: inject('demoShopUrl'), persona, journey, runId: `it-${persona}-${journey}-${Date.now().toString(36)}` }), {
    llm: new ReplayProvider({ policy: demoShopPolicy }),
    sink,
  });
  const rules = result.findings.map((f) => f.ruleId ?? `${f.source}:${f.category}`);
  return { result, sink, rules };
}

afterAll(async () => {
  await closeBrowser();
});

describe('agent engine with the replay model', () => {
  it('with private addresses blocked, still loads the trusted demo shop’s own CSS and scripts (the live demo runs it at 127.0.0.1)', async () => {
    const base = new URL(inject('demoShopUrl'));
    base.hostname = '127.0.0.1';
    const saved = process.env.DEMO_SHOP_URL;
    process.env.DEMO_SHOP_URL = base.origin;
    const config = {
      ...runConfig({ baseUrl: base.origin, persona: 'jordan', journey: 'find-return-policy', runId: `it-private-${Date.now().toString(36)}` }),
      allowPrivateTargets: false,
    };
    const session = await BrowserSession.open(config);
    try {
      await session.gotoStart();
      const loaded = await session.page.evaluate(() => ({
        styles: [...document.styleSheets].some((sheet) => {
          try {
            return sheet.cssRules.length > 0;
          } catch {
            return false;
          }
        }),
        scripts: performance.getEntriesByType('resource').filter((e) => (e as PerformanceResourceTiming).initiatorType === 'script').length,
      }));
      expect(loaded.styles).toBe(true);
      expect(loaded.scripts).toBeGreaterThan(0);
    } finally {
      await session.close();
      if (saved === undefined) delete process.env.DEMO_SHOP_URL;
      else process.env.DEMO_SHOP_URL = saved;
    }
  });

  it('Jordan reaches payment and both the AI and the cost check flag the surprise fee', async () => {
    const { result, sink, rules } = await run('jordan', 'reach-checkout');
    expect(result.status, `${result.outcomeReason} | ${sink.steps.map((s) => `${s.url} ${JSON.stringify(s.action)} ${s.actionResult} ${s.actionError ?? ''}`).join(' // ')}`).toBe('COMPLETED');
    expect(sink.steps.at(-1)?.url).toContain('/checkout/payment');
    expect(rules).toContain('surprise-fee');
    expect(result.findings.some((f) => f.source === 'AI' && f.category === 'UNEXPECTED_COST')).toBe(true);
    // Every step is recorded with a screenshot and an action.
    expect(sink.steps.length).toBe(result.steps.length);
    expect(sink.steps.every((s) => s.action)).toBe(true);
  });

  it('Alex (keyboard only) gives up because focus is invisible', async () => {
    const { result, sink, rules } = await run('alex', 'reach-checkout');
    expect(result.status, `${result.outcomeReason} | ${sink.steps.map((s) => `${s.url} ${JSON.stringify(s.action)} ${s.actionResult} ${s.actionError ?? ''}`).join(' // ')}`).toBe('ABANDONED');
    expect(rules).toContain('focus-visible');
    expect(result.findings.some((f) => f.source === 'AI' && f.category === 'ACCESSIBILITY')).toBe(true);
  });

  it('Margaret finds the return policy and the T&Cs link is reported', async () => {
    const { result, sink, rules } = await run('margaret', 'find-return-policy');
    expect(result.status, `${result.outcomeReason} | ${sink.steps.map((s) => `${s.url} ${JSON.stringify(s.action)} ${s.actionResult} ${s.actionError ?? ''}`).join(' // ')}`).toBe('COMPLETED');
    expect(rules).toContain('returns-link');
    expect(rules).toContain('heavy-image');
    expect(result.findings.some((f) => f.source === 'AI' && f.category === 'MISSING_INFO')).toBe(true);
  });

  it('Priya signs up despite the vague password error, which is reported', async () => {
    const { result, sink, rules } = await run('priya', 'sign-up');
    expect(result.status, `${result.outcomeReason} | ${sink.steps.map((s) => `${s.url} ${JSON.stringify(s.action)} ${s.actionResult} ${s.actionError ?? ''}`).join(' // ')}`).toBe('COMPLETED');
    expect(rules).toContain('vague-form-error');
    expect(rules).toContain('axe:button-name');
    expect(rules).toContain('axe:link-name');
  });

  it('Sam on a phone reports the hidden search', async () => {
    const { result, sink } = await run('sam', 'find-return-policy');
    expect(result.status, `${result.outcomeReason} | ${sink.steps.map((s) => `${s.url} ${JSON.stringify(s.action)} ${s.actionResult} ${s.actionError ?? ''}`).join(' // ')}`).toBe('COMPLETED');
    expect(result.findings.some((f) => f.source === 'AI' && f.category === 'MOBILE_LAYOUT')).toBe(true);
  });
});
