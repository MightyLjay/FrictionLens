// Stable fingerprints for findings so the same problem found by several personas or in
// several batches becomes one Finding row (section 5.7 / Phase 5).
import { sha256Hex } from './crypto';

export interface FingerprintInput {
  category: string;
  pageUrl: string;
  /** Rule id for automatic checks, e.g. "axe:color-contrast", "focus-visible", "http-status". */
  ruleId?: string | null;
  /** Selector, failing request URL or normalized error message for automatic checks. */
  target?: string | null;
  /** Site-wide problems (shared header, global CSS) ignore the page path. */
  siteWide?: boolean;
  /** Element the AI pointed at, if any. */
  element?: { role?: string | null; name?: string | null } | null;
  title: string;
}

const STOPWORDS = new Set(
  'a an and are as at be but by can cannot could did do does for from has have how i in into is it its my no not of on or the their there this to too was what when where which who why will with without you your'.split(
    ' ',
  ),
);

/** Lowercased path with ids, hashes and numbers replaced by ":id". */
export function normalizePath(url: string): string {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    pathname = url.split(/[?#]/)[0] ?? url;
  }
  const segments = pathname
    .split('/')
    .filter(Boolean)
    .map((raw) => {
      let s: string;
      try {
        s = decodeURIComponent(raw).toLowerCase();
      } catch {
        s = raw.toLowerCase();
      }
      if (/^\d+$/.test(s)) return ':id';
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s)) return ':id';
      if (/^[0-9a-f]{16,}$/.test(s)) return ':id';
      if (/^c[a-z0-9]{20,}$/.test(s) && /\d/.test(s)) return ':id';
      return s;
    });
  return `/${segments.join('/')}`;
}

/** Normalizes an error message so the same error with different ids/numbers matches. */
export function normalizeMessage(message: string): string {
  return message
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/\b[0-9a-f]{8,}\b/g, '<id>')
    .replace(/\d+/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

export function titleTokens(title: string): string[] {
  const tokens = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map((t) => t.replace(/(ing|ed|es|s)$/, ''))
    .filter((t) => t.length > 1);
  return [...new Set(tokens)].sort();
}

export function jaccard(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 1;
  const setB = new Set(b);
  const intersection = a.filter((t) => setB.has(t)).length;
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : intersection / union;
}

export function elementKey(element: FingerprintInput['element']): string | null {
  if (!element) return null;
  const role = (element.role ?? '').trim().toLowerCase();
  const name = (element.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
  if (!role && !name) return null;
  return `${role}:${name}`;
}

export function findingFingerprint(input: FingerprintInput): string {
  const parts: string[] = [input.category];
  parts.push(input.siteWide ? '*' : normalizePath(input.pageUrl));
  if (input.ruleId) {
    parts.push(`rule:${input.ruleId}`);
    if (input.target) parts.push(`target:${input.target.trim().toLowerCase().slice(0, 300)}`);
  } else {
    const el = elementKey(input.element);
    parts.push(el ? `el:${el}` : `title:${titleTokens(input.title).slice(0, 8).join(' ')}`);
  }
  return sha256Hex(parts.join('|')).slice(0, 40);
}

export interface SimilarityCandidate {
  id: string;
  category: string;
  pageUrl: string | null;
  title: string;
  elementKey?: string | null;
  source: 'AI' | 'AUTOMATIC';
}

/**
 * AI findings rarely use the same words twice. When no fingerprint matches, an existing
 * finding is treated as the same problem if it has the same category and page, and either
 * points at the same element or has a similar title (Jaccard >= 0.5 on content words).
 */
export function findSimilarFinding<T extends SimilarityCandidate>(
  candidates: T[],
  finding: { category: string; pageUrl: string; title: string; elementKey?: string | null },
  threshold = 0.5,
): T | undefined {
  const path = normalizePath(finding.pageUrl);
  const tokens = titleTokens(finding.title);
  let best: { candidate: T; score: number } | undefined;
  for (const c of candidates) {
    if (c.source !== 'AI' || c.category !== finding.category) continue;
    if (!c.pageUrl || normalizePath(c.pageUrl) !== path) continue;
    if (finding.elementKey && c.elementKey && finding.elementKey === c.elementKey) return c;
    const score = jaccard(tokens, titleTokens(c.title));
    if (score >= threshold && (!best || score > best.score)) best = { candidate: c, score };
  }
  return best?.candidate;
}
