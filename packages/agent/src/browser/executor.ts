// Executes one take_action decision in the browser (section 5.2), with the keyboard-only
// rules: clicks are rejected, typing goes into the focused field, scrolling uses PageDown.
import { normalizeKey, truncate, type AgentAction } from '@fl/shared';
import type { Page } from 'playwright';
import { fillSecrets, type SecretValues } from '../identity';
import type { Box, ElementInfo } from '../types';
import { FOCUS_SCRIPT, type FocusInfo } from './page-scripts';
import type { BrowserSession } from './session';

export async function evalScript<T>(page: Page, script: string, arg?: unknown): Promise<T> {
  const expression = arg === undefined ? `(${script})()` : `(${script})(${JSON.stringify(arg)})`;
  return (await page.evaluate(expression)) as T;
}

export interface ExecuteContext {
  session: BrowserSession;
  elements: ElementInfo[];
  keyboardOnly: boolean;
  touch: boolean;
  secrets: SecretValues;
  paymentAllowed: boolean;
  viewportHeight: number;
}

export interface ActionOutcome {
  result: 'OK' | 'FAILED' | 'NO_EFFECT';
  error: string | null;
  feedback: string[];
  targetBox: Box | null;
  targetLabel: string | null;
  navigated: boolean;
  /** Keyboard focus after a key press (keyboard personas). */
  focus: FocusInfo | null;
}

interface PageState {
  url: string;
  mutations: number;
  scrollY: number;
  focusKey: string;
}

async function pageState(page: Page): Promise<PageState> {
  const url = page.url();
  try {
    const data = await page.evaluate(
      `(() => { const a = document.activeElement; return { m: window.__fl ? window.__fl.mutations : 0, y: Math.round(window.scrollY), f: a ? a.tagName + '#' + (a.getAttribute('data-fl-id') || '') + (a.id || '') : '' }; })()`,
    );
    const d = data as { m: number; y: number; f: string };
    return { url, mutations: d.m, scrollY: d.y, focusKey: d.f };
  } catch {
    return { url, mutations: -1, scrollY: 0, focusKey: '' };
  }
}

export function elementLabel(e: ElementInfo): string {
  return `[${e.id}] ${e.role} ${e.name ? `"${truncate(e.name, 60)}"` : '(no label)'}`;
}

const PAYMENT_PATTERN = /card.?num|cc.?num|credit.?card|cvc|cvv|security.?code|card.?code|expir/i;

export function isPaymentElement(e: Pick<ElementInfo, 'autocomplete' | 'name' | 'placeholder'>): boolean {
  const ac = (e.autocomplete ?? '').toLowerCase();
  if (ac.startsWith('cc-')) return true;
  return PAYMENT_PATTERN.test(`${e.name} ${e.placeholder ?? ''}`);
}

function describeClickError(err: unknown): string {
  const msg = (err as Error)?.message ?? String(err);
  if (/intercepts pointer events/i.test(msg)) return 'Something was covering that element, so the click did not reach it.';
  if (/not visible|outside of the viewport/i.test(msg)) return 'That element is not visible, so it could not be used.';
  if (/disabled/i.test(msg)) return 'That element is disabled.';
  if (/detached|not attached/i.test(msg)) return 'The page changed before the element could be used. Look again.';
  if (/timeout/i.test(msg)) return 'That element did not respond.';
  return `That did not work (${truncate(msg.split('\n')[0] ?? msg, 140)}).`;
}

/** Focus inside an iframe counts as payment: card fields from Stripe, Adyen and others live in iframes. */
async function focusedIsPayment(page: Page): Promise<boolean> {
  return (await page.evaluate(
    `(() => { const el = document.activeElement; if (!el) return false; if (el.tagName === 'IFRAME') return true; const s = ((el.getAttribute('autocomplete')||'') + ' ' + (el.getAttribute('name')||'') + ' ' + (el.id||'') + ' ' + (el.getAttribute('placeholder')||'') + ' ' + (el.getAttribute('aria-label')||'')).toLowerCase(); return s.trim().startsWith('cc-') || /cc-|card.?num|cc.?num|credit.?card|cvc|cvv|security.?code|card.?code|expir/.test(s); })()`,
  )) as boolean;
}

export async function executeAction(action: AgentAction, ctx: ExecuteContext): Promise<ActionOutcome> {
  const startPage = ctx.session.page;
  const target = action.targetId != null ? ctx.elements.find((e) => e.id === action.targetId) : undefined;
  const out: ActionOutcome = {
    result: 'OK',
    error: null,
    feedback: [],
    targetBox: target?.bbox ?? null,
    targetLabel: target ? elementLabel(target) : null,
    navigated: false,
    focus: null,
  };
  const fail = (message: string): ActionOutcome => {
    out.result = 'FAILED';
    out.error = message;
    out.feedback.push(message);
    return out;
  };

  if (action.type === 'goal_reached' || action.type === 'give_up') return out;
  if (ctx.keyboardOnly && (action.type === 'click' || action.type === 'select')) {
    return fail('You cannot use a mouse. Use Tab or Shift+Tab to move the keyboard focus and Enter or Space to activate.');
  }

  const before = await pageState(startPage);
  const page = startPage;
  const locator = (e: ElementInfo) => page.locator(`[data-fl-id="${e.id}"]`).first();

  try {
    switch (action.type) {
      case 'click': {
        if (!target) return fail(`There is no element [${action.targetId}] on this page.`);
        const loc = locator(target);
        try {
          await loc.scrollIntoViewIfNeeded({ timeout: 3000 });
          if (ctx.touch) await loc.tap({ timeout: 5000 });
          else await loc.click({ timeout: 5000 });
        } catch (err) {
          return fail(describeClickError(err));
        }
        break;
      }
      case 'type': {
        const text = action.text ?? '';
        const value = fillSecrets(text, ctx.secrets);
        if (ctx.keyboardOnly) {
          const editable = (await page.evaluate(
            `(() => { const el = document.activeElement; return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox','radio','submit','button','reset','image','file','range','color'].includes((el.type||'').toLowerCase()))); })()`,
          )) as boolean;
          if (!editable) return fail('Nothing you can type into has keyboard focus. Move the focus to a text field with Tab first.');
          if (!ctx.paymentAllowed && (await focusedIsPayment(page))) {
            return fail('Payment details are never entered during a test on this site.');
          }
          await page.keyboard.press('ControlOrMeta+A');
          await page.keyboard.press('Backspace');
          await page.keyboard.type(value, { delay: 10 });
        } else {
          if (!target) return fail(`There is no element [${action.targetId}] on this page.`);
          if (!ctx.paymentAllowed && isPaymentElement(target)) {
            return fail('Payment details are never entered during a test on this site.');
          }
          const loc = locator(target);
          try {
            await loc.scrollIntoViewIfNeeded({ timeout: 3000 });
            if (ctx.touch) await loc.tap({ timeout: 5000 });
            await loc.fill(value, { timeout: 5000 });
          } catch (err) {
            const msg = (err as Error)?.message ?? '';
            if (/not an <input>|not editable|Element is not/i.test(msg)) return fail(`[${target.id}] is not a field you can type into.`);
            return fail(describeClickError(err));
          }
        }
        break;
      }
      case 'select': {
        if (!target) return fail(`There is no element [${action.targetId}] on this page.`);
        const text = action.text ?? '';
        const loc = locator(target);
        if (target.tag === 'select') {
          try {
            await loc.selectOption({ label: text }, { timeout: 5000 });
          } catch {
            try {
              await loc.selectOption(text, { timeout: 5000 });
            } catch {
              return fail(`"${truncate(text, 60)}" is not one of the options in [${target.id}].`);
            }
          }
        } else {
          try {
            await loc.click({ timeout: 5000 });
            out.feedback.push(`[${target.id}] is not a standard drop-down, so it was clicked to open it.`);
          } catch (err) {
            return fail(describeClickError(err));
          }
        }
        break;
      }
      case 'press_key': {
        const key = normalizeKey(action.key ?? '');
        await page.keyboard.press(key === 'Space' ? ' ' : key);
        break;
      }
      case 'scroll': {
        const down = action.direction !== 'up';
        if (ctx.keyboardOnly) await page.keyboard.press(down ? 'PageDown' : 'PageUp');
        else await page.mouse.wheel(0, (down ? 1 : -1) * Math.round(ctx.viewportHeight * 0.8));
        await page.waitForTimeout(500);
        break;
      }
      case 'navigate_back': {
        if (ctx.keyboardOnly) await page.keyboard.press('Alt+ArrowLeft');
        else await page.goBack({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => null);
        break;
      }
      case 'wait': {
        await page.waitForTimeout(2500);
        break;
      }
    }
  } catch (err) {
    return fail(describeClickError(err));
  }

  // Give navigations and popups a moment to start, then wait for the new document.
  await page.waitForTimeout(350);
  const current = ctx.session.page;
  await current.waitForLoadState('domcontentloaded', { timeout: 15_000 }).catch(() => undefined);

  if (ctx.keyboardOnly || action.type === 'press_key') {
    out.focus = await evalScript<FocusInfo>(current, FOCUS_SCRIPT).catch(() => null);
  }

  const after = await pageState(current);
  out.navigated = current !== startPage || after.url !== before.url;
  const changed =
    out.navigated ||
    after.mutations !== before.mutations ||
    after.scrollY !== before.scrollY ||
    after.focusKey !== before.focusKey;
  const expectsChange =
    action.type === 'click' ||
    action.type === 'select' ||
    action.type === 'scroll' ||
    action.type === 'navigate_back' ||
    (action.type === 'press_key' && ['Enter', 'Space', 'Tab', 'Shift+Tab', 'PageDown', 'PageUp'].includes(normalizeKey(action.key ?? '')));
  if (expectsChange && !changed) {
    out.result = 'NO_EFFECT';
    out.feedback.push(
      action.type === 'scroll'
        ? 'The page did not scroll any further.'
        : action.type === 'navigate_back'
          ? 'There is no previous page to go back to.'
          : 'Nothing visible changed after your last action.',
    );
  }
  return out;
}
