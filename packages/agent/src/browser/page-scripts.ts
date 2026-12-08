// Scripts that run inside the page. They are plain JavaScript strings (not TypeScript
// functions) so transpilers can't inject helpers that don't exist in the browser.
import type { Box, ElementInfo } from '../types';

/** Installed in every page before its own scripts run: Web Vitals, a DOM change counter and CSS zoom. */
export function initScript(zoomPercent: number): string {
  const zoom = Math.max(0.25, Math.min(5, zoomPercent / 100));
  return `(() => {
  if (window.top !== window || window.__fl) return;
  const fl = (window.__fl = { lcp: 0, cls: 0, mutations: 0, styleBase: new WeakMap() });
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) fl.lcp = Math.max(fl.lcp, e.renderTime || e.loadTime || e.startTime || 0);
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch (e) {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) fl.cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (e) {}
  const observe = () => {
    try {
      new MutationObserver((records) => {
        for (const r of records) if (r.attributeName !== 'data-fl-id') fl.mutations++;
      }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    } catch (e) {}
  };
  if (document.documentElement) observe(); else document.addEventListener('DOMContentLoaded', observe);
  const ZOOM = ${zoom};
  if (ZOOM !== 1) {
    const apply = () => { if (document.documentElement) document.documentElement.style.setProperty('zoom', String(ZOOM)); };
    apply();
    document.addEventListener('readystatechange', apply);
    document.addEventListener('DOMContentLoaded', apply);
  }
})();`;
}

export interface CollectResult {
  url: string;
  title: string;
  viewport: { width: number; height: number };
  scroll: { x: number; y: number; height: number; width: number };
  elements: ElementInfo[];
  omitted: number;
  focusedId: number | null;
  visibleText: string;
  hasPasswordField: boolean;
  payment: { visible: boolean; reason: string | null };
  captcha: { detected: boolean; reason: string | null };
  mutations: number;
}

/** Labels interactive elements with data-fl-id and returns the element list plus page facts. */
export const COLLECT_SCRIPT = `(opts) => {
  const MAX = opts.max;
  const fl = window.__fl || (window.__fl = { lcp: 0, cls: 0, mutations: 0, styleBase: new WeakMap() });
  for (const el of document.querySelectorAll('[data-fl-id]')) el.removeAttribute('data-fl-id');
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=option],[role=switch],[role=combobox],[role=textbox],[role=searchbox],[role=slider],[role=spinbutton],[contenteditable=""],[contenteditable=true],[tabindex]:not([tabindex="-1"]),[onclick]';
  const vw = window.innerWidth, vh = window.innerHeight;
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const textOf = (el) => clean(el.innerText !== undefined ? el.innerText : el.textContent);
  const implicitRole = (el) => {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.split(/\\s+/)[0];
    const tag = el.tagName.toLowerCase();
    if (tag === 'a') return 'link';
    if (tag === 'button' || tag === 'summary') return 'button';
    if (tag === 'select') return el.multiple ? 'listbox' : 'combobox';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'input') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      const map = { checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', search: 'searchbox', submit: 'button', button: 'button', reset: 'button', image: 'button', file: 'button' };
      return map[t] || 'textbox';
    }
    if (el.isContentEditable) return 'textbox';
    return 'generic';
  };
  const accName = (el) => {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = clean(by.split(/\\s+/).map((id) => document.getElementById(id)).filter(Boolean).map(textOf).join(' '));
      if (t) return t;
    }
    const aria = clean(el.getAttribute('aria-label'));
    if (aria) return aria;
    const tag = el.tagName;
    if (el.labels && el.labels.length) {
      const t = clean(Array.from(el.labels).map(textOf).join(' '));
      if (t) return t;
    }
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'reset') return clean(el.value) || (type === 'submit' ? 'Submit' : '');
      if (type === 'image') return clean(el.getAttribute('alt'));
    }
    if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
      const t = textOf(el);
      if (t) return t.slice(0, 120);
      const img = el.querySelector('img[alt]');
      if (img && clean(img.getAttribute('alt'))) return clean(img.getAttribute('alt'));
      const svgTitle = el.querySelector('svg title');
      if (svgTitle && textOf(svgTitle)) return textOf(svgTitle);
    }
    const title = clean(el.getAttribute('title'));
    if (title) return title;
    return clean(el.getAttribute('placeholder'));
  };
  const styleSig = (el) => {
    const cs = getComputedStyle(el);
    return [cs.outlineStyle, cs.outlineWidth, cs.outlineColor, cs.boxShadow, cs.borderTopColor, cs.borderBottomColor, cs.borderBottomWidth, cs.backgroundColor, cs.color, cs.textDecorationLine].join('|');
  };
  const candidates = [];
  const seen = new Set();
  for (const el of document.querySelectorAll(SEL)) {
    if (seen.has(el)) continue;
    seen.add(el);
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    if (el.closest('[inert]')) continue;
    const inView = r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
    let position = 'in-view';
    if (!inView) position = r.bottom <= 0 ? 'above' : r.top >= vh ? 'below' : r.right <= 0 ? 'left' : 'right';
    const dist = inView ? 0 : r.top >= vh ? r.top - vh : r.bottom <= 0 ? -r.bottom + vh : 0;
    candidates.push({ el, r, inView, position, dist });
  }
  candidates.sort((a, b) => a.dist - b.dist);
  const chosen = candidates.slice(0, MAX);
  const omitted = candidates.length - chosen.length;
  const inDoc = chosen.map((c) => c.el);
  const order = new Map();
  inDoc.slice().sort((a, b) => (a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)).forEach((el, i) => order.set(el, i + 1));
  const elements = [];
  for (const c of chosen) {
    const el = c.el;
    const id = order.get(el);
    el.setAttribute('data-fl-id', String(id));
    if (el !== document.activeElement) fl.styleBase.set(el, styleSig(el));
    const tag = el.tagName.toLowerCase();
    const type = tag === 'input' ? (el.getAttribute('type') || 'text').toLowerCase() : null;
    let value = null;
    if (tag === 'input' && type !== 'checkbox' && type !== 'radio' && type !== 'submit' && type !== 'button') value = type === 'password' ? (el.value ? '•'.repeat(Math.min(12, el.value.length)) : '') : el.value;
    else if (tag === 'textarea') value = el.value;
    else if (tag === 'select') value = el.selectedOptions && el.selectedOptions[0] ? clean(el.selectedOptions[0].textContent) : '';
    let checked = null;
    if (type === 'checkbox' || type === 'radio') checked = !!el.checked;
    else if (el.getAttribute('aria-checked')) checked = el.getAttribute('aria-checked') === 'true';
    const name = accName(el);
    const text = tag === 'select' ? clean(Array.from(el.options || []).slice(0, 8).map((o) => o.textContent).join(' / ')) : textOf(el).slice(0, 80);
    elements.push({
      id,
      role: implicitRole(el),
      name: name.slice(0, 160),
      text,
      tag,
      inputType: type,
      value: value === null ? null : String(value).slice(0, 80),
      disabled: !!(el.disabled || el.getAttribute('aria-disabled') === 'true'),
      checked,
      required: !!(el.required || el.getAttribute('aria-required') === 'true'),
      bbox: { x: Math.round(c.r.left), y: Math.round(c.r.top), width: Math.round(c.r.width), height: Math.round(c.r.height) },
      inView: c.inView,
      position: c.position,
      href: tag === 'a' ? el.href || null : null,
      inChrome: !!el.closest('header,nav,footer,[role=banner],[role=navigation],[role=contentinfo]'),
      autocomplete: el.getAttribute('autocomplete'),
      placeholder: el.getAttribute('placeholder'),
    });
  }
  elements.sort((a, b) => a.id - b.id);
  const active = document.activeElement;
  const focusedId = active && active.getAttribute && active.getAttribute('data-fl-id') ? Number(active.getAttribute('data-fl-id')) : null;
  const bodyText = document.body ? (document.body.innerText || '') : '';
  const visibleText = bodyText.slice(0, 30000);
  const hasPasswordField = !!document.querySelector('input[type=password]');
  let payment = { visible: false, reason: null };
  const ccField = Array.from(document.querySelectorAll('input,select')).find((el) => {
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    const key = ((el.getAttribute('name') || '') + ' ' + (el.id || '')).toLowerCase();
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && (ac.startsWith('cc-number') || ac.startsWith('cc-csc') || /card.?num|cc.?num|cvc|cvv|card.?code/.test(key));
  });
  if (ccField) payment = { visible: true, reason: 'card field' };
  else {
    const frame = Array.from(document.querySelectorAll('iframe')).find((f) => /js\\.stripe\\.com|braintreegateway|adyen|checkout\\.com|paypal\\.com|squareup|klarna|authorize\\.net/i.test(f.src || ''));
    if (frame) payment = { visible: true, reason: 'payment iframe' };
  }
  let captcha = { detected: false, reason: null };
  const captchaFrame = Array.from(document.querySelectorAll('iframe')).find((f) => /recaptcha|hcaptcha|challenges\\.cloudflare\\.com|arkoselabs|funcaptcha|geo\\.captcha-delivery|perimeterx|px-captcha/i.test(f.src || ''));
  if (captchaFrame) captcha = { detected: true, reason: 'CAPTCHA widget' };
  else if (/verify (that )?you are (a )?human|are you a robot|unusual traffic from your|checking your browser before|press (and|&) hold|please complete the security check|attention required! \\| cloudflare|access to this page has been denied/i.test(bodyText.slice(0, 5000))) captcha = { detected: true, reason: 'bot check page' };
  return {
    url: location.href,
    title: document.title || '',
    viewport: { width: vw, height: vh },
    scroll: { x: Math.round(window.scrollX), y: Math.round(window.scrollY), height: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth },
    elements,
    omitted,
    focusedId,
    visibleText,
    hasPasswordField,
    payment,
    captcha,
    mutations: fl.mutations,
  };
}`;

export interface FocusInfo {
  id: number | null;
  tag: string | null;
  name: string;
  /** null when nothing (or only the page body) has focus. */
  hasIndicator: boolean | null;
  box: Box | null;
  inView: boolean;
}

/** Where keyboard focus is and whether it is visibly marked (compared with the element's unfocused style). */
export const FOCUS_SCRIPT = `() => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { id: null, tag: null, name: '', hasIndicator: null, box: null, inView: false };
  const cs = getComputedStyle(el);
  const sig = [cs.outlineStyle, cs.outlineWidth, cs.outlineColor, cs.boxShadow, cs.borderTopColor, cs.borderBottomColor, cs.borderBottomWidth, cs.backgroundColor, cs.color, cs.textDecorationLine].join('|');
  const base = window.__fl && window.__fl.styleBase ? window.__fl.styleBase.get(el) : undefined;
  let hasIndicator;
  if (base !== undefined) hasIndicator = base !== sig;
  else hasIndicator = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
  const r = el.getBoundingClientRect();
  const name = ((el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('title') || '') + '').replace(/\\s+/g, ' ').trim().slice(0, 80);
  const id = el.getAttribute('data-fl-id');
  return {
    id: id ? Number(id) : null,
    tag: el.tagName.toLowerCase(),
    name,
    hasIndicator: !!hasIndicator,
    box: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
    inView: r.bottom > 0 && r.top < window.innerHeight,
  };
}`;

export interface PageMetrics {
  lcp: number;
  cls: number;
  mutations: number;
  images: { url: string; bytes: number }[];
  horizontalOverflow: number;
  smallTargets: { selector: string; name: string; width: number; height: number }[];
  hasReturnsLink: boolean;
}

/** Facts for the once-per-page automatic checks. */
export const METRICS_SCRIPT = `() => {
  const fl = window.__fl || { lcp: 0, cls: 0, mutations: 0 };
  const images = [];
  for (const e of performance.getEntriesByType('resource')) {
    const isImage = e.initiatorType === 'img' || e.initiatorType === 'image' || /\\.(png|jpe?g|gif|webp|avif|bmp|tiff?)(\\?|$)/i.test(e.name);
    if (!isImage) continue;
    const bytes = e.encodedBodySize || e.transferSize || 0;
    if (bytes) images.push({ url: e.name, bytes });
  }
  const vw = window.innerWidth;
  const overflow = Math.max(0, document.documentElement.scrollWidth - vw);
  const cssPath = (el) => {
    if (el.id) return '#' + CSS.escape(el.id);
    const parts = [];
    let node = el;
    for (let depth = 0; node && node.nodeType === 1 && depth < 4; depth++) {
      let part = node.tagName.toLowerCase();
      const cls = Array.from(node.classList || []).slice(0, 2).map((c) => '.' + CSS.escape(c)).join('');
      part += cls;
      const parent = node.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(node) + 1) + ')';
      }
      parts.unshift(part);
      if (node.id) break;
      node = parent;
    }
    return parts.join(' > ');
  };
  const smallTargets = [];
  for (const el of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,[role=button],[role=link]')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.bottom < 0 || r.top > window.innerHeight * 3) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (el.tagName === 'A' && el.closest('p,li') && (el.closest('p,li').innerText || '').length > (el.innerText || '').length + 20) continue;
    if (r.width < 24 || r.height < 24) {
      smallTargets.push({ selector: cssPath(el), name: ((el.getAttribute('aria-label') || el.innerText || '') + '').trim().slice(0, 60), width: Math.round(r.width), height: Math.round(r.height) });
      if (smallTargets.length >= 12) break;
    }
  }
  const hasReturnsLink = Array.from(document.querySelectorAll('a,button')).some((el) => /\\b(returns?|refunds?|exchanges?)\\b/i.test(((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '')).trim()));
  return { lcp: Math.round(fl.lcp || 0), cls: Math.round((fl.cls || 0) * 1000) / 1000, mutations: fl.mutations || 0, images, horizontalOverflow: overflow, smallTargets, hasReturnsLink };
}`;

/** Short visible error messages near forms (for the vague-validation check). */
export const ERROR_MESSAGES_SCRIPT = `() => {
  const sel = '[role=alert],[aria-live=assertive],.error,.errors,.error-message,.form-error,.invalid-feedback,.field-error,[class*="error" i],[id*="error" i]';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
    if (t && t.length <= 140) out.push(t);
  }
  return Array.from(new Set(out)).slice(0, 20);
}`;

export const MUTATIONS_SCRIPT = `() => (window.__fl ? window.__fl.mutations : 0)`;
