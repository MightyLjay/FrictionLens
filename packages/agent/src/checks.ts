// Automatic (non-AI) checks, section 5.5. Page-level checks run once per page URL per run;
// network, error and cost checks run every step. Every finding links to the step it came from.
import { AxeBuilder } from '@axe-core/playwright';
import { formatNumber, truncate, type Severity } from '@fl/shared';
import { isVerifiedHost, normalizeMessage, normalizePath, type SiteDomainScope } from '@fl/shared/server';
import type { Page } from 'playwright';
import { evalScript } from './browser/executor';
import { ERROR_MESSAGES_SCRIPT, METRICS_SCRIPT, type FocusInfo, type PageMetrics } from './browser/page-scripts';
import type { SessionEvents } from './browser/session';
import type { EnginePersona, EngineSite, RawFinding } from './types';

export interface CheckState {
  checkedPages: Set<string>;
  reported: Set<string>;
  feeLabelsSeen: Set<string>;
  sawPriceSummary: boolean;
  invisibleFocusCount: number;
  counter: number;
  axeEnabled: boolean;
}

export function createCheckState(): CheckState {
  return {
    checkedPages: new Set(),
    reported: new Set(),
    feeLabelsSeen: new Set(),
    sawPriceSummary: false,
    invisibleFocusCount: 0,
    counter: 0,
    axeEnabled: process.env.FL_DISABLE_AXE !== '1',
  };
}

interface Ctx {
  url: string;
  stepIndex: number;
  state: CheckState;
}

function finding(ctx: Ctx, key: string, f: Omit<RawFinding, 'localId' | 'source' | 'pageUrl' | 'stepIndex'>): RawFinding | null {
  if (ctx.state.reported.has(key)) return null;
  ctx.state.reported.add(key);
  ctx.state.counter += 1;
  return { localId: `a${ctx.state.counter}`, source: 'AUTOMATIC', pageUrl: ctx.url, stepIndex: ctx.stepIndex, ...f };
}

export function pageKey(url: string): string {
  try {
    return `${new URL(url).origin}${normalizePath(url)}`;
  } catch {
    return url;
  }
}

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Viewport box of the element a check points at, so the dashboard can outline it on the
 * step screenshot (taken right after the checks, at the same scroll position).
 */
async function visibleBox(page: Page, target: unknown[]): Promise<Pick<RawFinding['evidence'], 'box' | 'viewport'>> {
  if (target.length !== 1 || typeof target[0] !== 'string') return {};
  const viewport = page.viewportSize();
  if (!viewport) return {};
  const bb = await page
    .locator(target[0])
    .first()
    .boundingBox({ timeout: 300 })
    .catch(() => null);
  if (!bb || bb.width <= 0 || bb.height <= 0) return {};
  if (bb.y + bb.height <= 0 || bb.y >= viewport.height || bb.x + bb.width <= 0 || bb.x >= viewport.width) return {};
  return {
    box: { x: Math.round(bb.x), y: Math.round(bb.y), width: Math.round(bb.width), height: Math.round(bb.height) },
    viewport: { width: viewport.width, height: viewport.height },
  };
}

async function axeFindings(page: Page, ctx: Ctx): Promise<RawFinding[]> {
  if (!ctx.state.axeEnabled) return [];
  let results;
  try {
    // Legacy mode runs axe inside the page. The default mode opens a blank tab for every scan,
    // which the session treats as a popup and which leaves the tested page in the background.
    results = await new AxeBuilder({ page }).withTags(AXE_TAGS).setLegacyMode(true).analyze();
  } catch {
    return [];
  }
  const out: RawFinding[] = [];
  for (const v of results.violations) {
    if (v.impact !== 'serious' && v.impact !== 'critical') continue;
    // Split nodes into site-wide chrome (header/nav/footer) and page content so shared
    // components dedupe across pages.
    const groups = new Map<string, typeof v.nodes>();
    for (const node of v.nodes) {
      const target = node.target.map((t) => (typeof t === 'string' ? t : JSON.stringify(t))).join(' ');
      const chrome = /(^|\s|>)(header|nav|footer)\b|banner|navigation|contentinfo/i.test(target) || /<(header|nav|footer)\b/i.test(node.html);
      const groupKey = chrome ? `chrome:${target}` : 'page';
      const list = groups.get(groupKey) ?? [];
      list.push(node);
      groups.set(groupKey, list);
    }
    for (const [groupKey, nodes] of groups) {
      const siteWide = groupKey.startsWith('chrome:');
      const severity: Severity = v.impact === 'critical' ? 'HIGH' : 'MEDIUM';
      const first = nodes[0]!;
      const selector = first.target.map(String).join(' ');
      const key = `axe:${v.id}:${siteWide ? groupKey : pageKey(ctx.url)}`;
      if (ctx.state.reported.has(key)) continue;
      const located = await visibleBox(page, first.target);
      const f = finding(ctx, key, {
        category: 'ACCESSIBILITY',
        severity,
        title: siteWide ? `${v.help} (${truncate(selector, 60)})` : v.help,
        description: `${v.description}. Found on ${nodes.length} element${nodes.length === 1 ? '' : 's'}${
          first.failureSummary ? `: ${truncate(first.failureSummary.replace(/\s+/g, ' '), 300)}` : '.'
        }`,
        suggestedFix: `${v.help}. See ${v.helpUrl}`,
        ruleId: `axe:${v.id}`,
        target: siteWide ? selector : undefined,
        siteWide,
        element: null,
        evidence: {
          selector,
          html: truncate(first.html, 400),
          nodes: nodes.slice(0, 5).map((n) => ({ selector: n.target.map(String).join(' '), html: truncate(n.html, 300) })),
          helpUrl: v.helpUrl,
          ...located,
        },
      });
      if (f) out.push(f);
    }
  }
  return out;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.round(bytes / 1000)} KB`;
}

/** Once-per-page checks: axe, Web Vitals, heavy images, mobile layout, returns link. */
export async function runPageChecks(
  page: Page,
  opts: Ctx & { persona: EnginePersona; site: EngineSite; isFirstPage: boolean; events: SessionEvents },
): Promise<RawFinding[]> {
  const key = pageKey(opts.url);
  if (opts.state.checkedPages.has(key)) return [];
  opts.state.checkedPages.add(key);
  const ctx: Ctx = { url: opts.url, stepIndex: opts.stepIndex, state: opts.state };
  const out: RawFinding[] = [];

  out.push(...(await axeFindings(page, ctx)));

  let metrics: PageMetrics | null = null;
  try {
    metrics = await evalScript<PageMetrics>(page, METRICS_SCRIPT);
  } catch {
    metrics = null;
  }
  if (metrics) {
    if (metrics.lcp > 4000) {
      const f = finding(ctx, `lcp:${key}`, {
        category: 'PERFORMANCE',
        severity: metrics.lcp > 8000 ? 'HIGH' : 'MEDIUM',
        title: `Main content takes ${(metrics.lcp / 1000).toFixed(1)} s to appear`,
        description: `Largest Contentful Paint was ${formatNumber(metrics.lcp)} ms on this device and network (good is under 2.5 s, poor is over 4 s).`,
        suggestedFix: 'Compress and correctly size the largest image or text block, preload it, and cut render-blocking scripts and styles.',
        ruleId: 'web-vitals:lcp',
        element: null,
        evidence: { metrics: { lcpMs: metrics.lcp } },
      });
      if (f) out.push(f);
    }
    if (metrics.cls > 0.25) {
      const f = finding(ctx, `cls:${key}`, {
        category: 'PERFORMANCE',
        severity: 'MEDIUM',
        title: 'Layout jumps while the page loads',
        description: `Cumulative Layout Shift was ${metrics.cls} (poor is over 0.25). Content moving under the cursor causes mis-taps.`,
        suggestedFix: 'Reserve space for images, ads and late-loading content with width/height or aspect-ratio.',
        ruleId: 'web-vitals:cls',
        element: null,
        evidence: { metrics: { cls: metrics.cls } },
      });
      if (f) out.push(f);
    }
    const imageSizes = new Map<string, number>();
    for (const img of [...metrics.images, ...opts.events.images]) {
      imageSizes.set(img.url, Math.max(imageSizes.get(img.url) ?? 0, img.bytes));
    }
    for (const [url, bytes] of imageSizes) {
      if (bytes <= 1_000_000) continue;
      const f = finding(ctx, `heavy-image:${url.split('?')[0]}`, {
        category: 'PERFORMANCE',
        severity: bytes > 3_000_000 ? 'MEDIUM' : 'LOW',
        title: `Image is ${formatBytes(bytes)}: ${truncate(url.split('/').pop()?.split('?')[0] ?? url, 60)}`,
        description: `An image of ${formatBytes(bytes)} is downloaded on this page. On a slow mobile connection that alone takes ${Math.round((bytes * 8) / 400_000)} s.`,
        suggestedFix: 'Serve a compressed WebP/AVIF version sized for the display (usually under 200 KB) and use responsive srcset.',
        ruleId: 'heavy-image',
        target: url.split('?')[0],
        siteWide: true,
        element: null,
        evidence: { requestUrl: url, metrics: { bytes } },
      });
      if (f) out.push(f);
    }
    if (opts.persona.deviceProfile.isMobile) {
      if (metrics.horizontalOverflow > 4) {
        const f = finding(ctx, `overflow:${key}`, {
          category: 'MOBILE_LAYOUT',
          severity: 'MEDIUM',
          title: 'Page scrolls sideways on a phone',
          description: `The page is ${metrics.horizontalOverflow}px wider than the ${opts.persona.deviceProfile.viewport.width}px screen, so content is cut off and the page wobbles sideways.`,
          suggestedFix: 'Find the element wider than the viewport (fixed widths, wide tables, long words) and let it shrink or wrap.',
          ruleId: 'mobile:horizontal-scroll',
          element: null,
          evidence: { metrics: { overflowPx: metrics.horizontalOverflow } },
        });
        if (f) out.push(f);
      }
      if (metrics.smallTargets.length >= 2) {
        const first = metrics.smallTargets[0]!;
        const f = finding(ctx, `tap-targets:${key}`, {
          category: 'MOBILE_LAYOUT',
          severity: 'LOW',
          title: `${metrics.smallTargets.length} tap targets are smaller than 24×24 px`,
          description: `Small controls are easy to miss with a thumb, e.g. ${first.name ? `"${first.name}"` : first.selector} is ${first.width}×${first.height}px.`,
          suggestedFix: 'Make tappable controls at least 24×24 px (44×44 px recommended) or add spacing around them.',
          ruleId: 'mobile:tap-target',
          element: null,
          evidence: { nodes: metrics.smallTargets.slice(0, 5).map((t) => ({ selector: t.selector, html: `${t.name} (${t.width}×${t.height})` })) },
        });
        if (f) out.push(f);
      }
    }
    if (opts.isFirstPage && opts.site.siteType === 'ECOMMERCE' && !metrics.hasReturnsLink) {
      const f = finding(ctx, 'returns-link', {
        category: 'MISSING_INFO',
        severity: 'MEDIUM',
        title: 'No link to the return policy',
        description: 'The first page has no link or button mentioning returns or refunds. Shoppers who check the return policy before buying cannot find it.',
        suggestedFix: 'Add a "Returns" link to the footer (and near the price or the cart) that leads to a plain-language return policy.',
        ruleId: 'returns-link',
        siteWide: true,
        element: null,
        evidence: {},
      });
      if (f) out.push(f);
    }
  }
  return out;
}

/** Failed requests (>= 400) and uncaught exceptions since the previous step. */
export function networkFindings(events: SessionEvents, ctx: Ctx & { scope: SiteDomainScope }): RawFinding[] {
  const out: RawFinding[] = [];
  for (const req of events.failedRequests) {
    let host = '';
    try {
      host = new URL(req.url).hostname;
    } catch {
      continue;
    }
    const sameSite = isVerifiedHost(host, ctx.scope);
    if (req.resourceType === 'document' && sameSite) {
      const f = finding(ctx, `doc:${req.status}:${req.url.split('#')[0]}`, {
        category: 'BROKEN_LINK',
        severity: req.status >= 500 || req.status === 0 ? 'HIGH' : 'MEDIUM',
        title: req.status ? `Page returns HTTP ${req.status}: ${truncate(normalizePath(req.url), 60)}` : `Page failed to load: ${truncate(normalizePath(req.url), 60)}`,
        description: `Loading ${req.url} ${req.status ? `returned HTTP ${req.status}` : 'failed'}.`,
        suggestedFix: req.status === 404 ? 'Fix or remove the link, or redirect the old address to the right page.' : 'Check the server logs for this page.',
        ruleId: 'http-document',
        target: req.url.split('#')[0],
        element: null,
        evidence: { requestUrl: req.url, status: req.status },
      });
      if (f) out.push(f);
    } else if ((req.resourceType === 'script' || req.resourceType === 'xhr' || req.resourceType === 'fetch') && sameSite) {
      const f = finding(ctx, `res:${req.status}:${req.url.split('?')[0]}`, {
        category: 'JS_ERROR',
        severity: 'MEDIUM',
        title: `${req.resourceType === 'script' ? 'Script' : 'Request'} fails with HTTP ${req.status || 'error'}: ${truncate(normalizePath(req.url), 60)}`,
        description: `${req.method} ${req.url} ${req.status ? `returned HTTP ${req.status}` : 'failed'} while the persona was on this page.`,
        suggestedFix: 'Check that the endpoint exists and handles this request; show the visitor a clear message if it fails.',
        ruleId: `http-${req.resourceType}`,
        target: req.url.split('?')[0],
        element: null,
        evidence: { requestUrl: req.url, status: req.status },
      });
      if (f) out.push(f);
    }
  }
  for (const message of events.pageErrors) {
    const f = finding(ctx, `pageerror:${normalizeMessage(message)}`, {
      category: 'JS_ERROR',
      severity: 'MEDIUM',
      title: `JavaScript error: ${truncate(message, 90)}`,
      description: `An uncaught exception was thrown on this page: ${truncate(message, 400)}`,
      suggestedFix: 'Reproduce with the trace, fix the exception, and make sure the page still works when a script fails.',
      ruleId: 'pageerror',
      target: normalizeMessage(message),
      siteWide: true,
      element: null,
      evidence: { message: truncate(message, 500) },
    });
    if (f) out.push(f);
  }
  return out;
}

const FEE_LABEL = /\b(fee|fees|handling|service charge|processing|convenience|surcharge|booking charge|admin(istration)? charge)\b/i;
const MONEY = /(?:[$€£¥]|USD|EUR|GBP|CAD|AUD)\s?\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*(?:\.\d{1,2})?\s?(?:[$€£]|USD|EUR|GBP)/;
const CHECKOUT_URL = /cart|basket|bag|checkout|review|payment|order|booking|summary/i;

export interface CostLine {
  label: string;
  amount: number;
}

/** Lines such as "Handling fee $7.99" or "Subtotal: $89.00". */
export function parseCostLines(text: string): CostLine[] {
  const out: CostLine[] = [];
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.length > 120) continue;
    const money = MONEY.exec(line);
    if (money) {
      const label = line.replace(money[0], '').replace(/[:\-–—]+\s*$/, '').trim();
      const amount = Number(money[0].replace(/[^\d.]/g, ''));
      if (label && /[a-z]/i.test(label) && label.length <= 60) out.push({ label, amount });
      else if (!label && i > 0) {
        // Label and amount on separate lines (common in order summaries).
        const prev = lines[i - 1]!;
        if (prev && prev.length <= 60 && /[a-z]/i.test(prev) && !MONEY.test(prev)) out.push({ label: prev, amount });
      }
    }
  }
  return out;
}

/** UNEXPECTED_COST: a fee that first appears late in checkout after a price summary was already shown. */
export function costFindings(visibleText: string, ctx: Ctx): RawFinding[] {
  const lines = parseCostLines(visibleText);
  const out: RawFinding[] = [];
  const hasSummary = lines.some((l) => /\b(sub-?total|total)\b/i.test(l.label));
  const fees = lines.filter((l) => FEE_LABEL.test(l.label) && l.amount > 0 && !/\b(free|no)\b/i.test(l.label));
  const inCheckout = CHECKOUT_URL.test(ctx.url) || hasSummary;
  for (const fee of fees) {
    const label = fee.label.toLowerCase();
    if (ctx.state.feeLabelsSeen.has(label)) continue;
    if (ctx.state.sawPriceSummary && inCheckout) {
      const f = finding(ctx, `fee:${label}`, {
        category: 'UNEXPECTED_COST',
        severity: 'HIGH',
        title: `"${truncate(fee.label, 40)}" of ${fee.amount.toFixed(2)} appears only at this step`,
        description: `A ${fee.label} (${fee.amount.toFixed(2)}) shows up for the first time here, after the shopper already saw a price summary. Surprise costs late in checkout are a top reason for cart abandonment.`,
        suggestedFix: 'Show every fee in the cart and on the product page, or include it in the item price.',
        ruleId: 'surprise-fee',
        target: label,
        element: null,
        evidence: { quote: `${fee.label} ${fee.amount.toFixed(2)}`, amounts: lines.slice(0, 12) },
      });
      if (f) out.push(f);
    }
  }
  for (const fee of fees) ctx.state.feeLabelsSeen.add(fee.label.toLowerCase());
  if (hasSummary) ctx.state.sawPriceSummary = true;
  return out;
}

const VAGUE_ERROR = /^(invalid( input| entry| data| value)?|error|an error (has )?occurred|something went wrong|please try again|try again|failed|not valid)[.!]?$/i;

/** FORM_VALIDATION: a form error that does not say what is wrong. */
export async function vagueErrorFindings(page: Page, ctx: Ctx): Promise<RawFinding[]> {
  let messages: string[] = [];
  try {
    messages = await evalScript<string[]>(page, ERROR_MESSAGES_SCRIPT);
  } catch {
    return [];
  }
  const out: RawFinding[] = [];
  for (const message of messages) {
    if (!VAGUE_ERROR.test(message.trim())) continue;
    const f = finding(ctx, `vague-error:${pageKey(ctx.url)}:${message.toLowerCase()}`, {
      category: 'FORM_VALIDATION',
      severity: 'HIGH',
      title: `Form error just says "${truncate(message, 40)}"`,
      description: `After submitting, the form shows "${message}" without saying which field is wrong or what the rules are, so the visitor has to guess.`,
      suggestedFix: 'Show the rules before submitting and put a specific message next to each field that needs fixing (e.g. "Use at least 12 characters, including a number").',
      ruleId: 'vague-form-error',
      target: message.toLowerCase(),
      element: null,
      evidence: { quote: message },
    });
    if (f) out.push(f);
  }
  return out;
}

/** ACCESSIBILITY: keyboard focus moved but nothing on screen shows where it is (after 3 such moves). */
export function focusFindings(focus: FocusInfo | null, ctx: Ctx): RawFinding[] {
  if (!focus || focus.hasIndicator !== false || !focus.inView) return [];
  ctx.state.invisibleFocusCount += 1;
  if (ctx.state.invisibleFocusCount < 3) return [];
  const f = finding(ctx, 'focus-visible', {
    category: 'ACCESSIBILITY',
    severity: 'HIGH',
    title: 'Keyboard focus is invisible',
    description: `Pressing Tab moves the focus (for example to a ${focus.tag ?? 'control'}${focus.name ? ` "${truncate(focus.name, 40)}"` : ''}), but nothing on screen shows where it is. Keyboard users cannot tell which link or button they are on (WCAG 2.4.7).`,
    suggestedFix: 'Remove `outline: none` from focusable elements, or replace it with a clearly visible :focus-visible style (e.g. a 2px outline with 3:1 contrast).',
    ruleId: 'focus-visible',
    siteWide: true,
    element: null,
    evidence: { selector: focus.tag ?? undefined },
  });
  return f ? [f] : [];
}

export function blockedFinding(reason: string, ctx: Ctx): RawFinding {
  ctx.state.counter += 1;
  return {
    localId: `a${ctx.state.counter}`,
    source: 'AUTOMATIC',
    category: 'BROKEN_FLOW',
    severity: 'HIGH',
    title: 'Bot protection blocked the test',
    description: `The tester was stopped by a ${reason}. Real visitors may be fine, but FrictionLens cannot test this journey until it is allowed through.`,
    suggestedFix:
      'Allowlist FrictionLens in your bot protection: let requests with the X-FrictionLens-Token header (Settings → Allowlist) or from the worker IP addresses through. FrictionLens never solves CAPTCHAs.',
    pageUrl: ctx.url,
    stepIndex: ctx.stepIndex,
    ruleId: 'bot-wall',
    siteWide: true,
    element: null,
    evidence: { message: reason },
  };
}
