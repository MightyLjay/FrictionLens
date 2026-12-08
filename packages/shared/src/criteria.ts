// Journey success criteria: a list of rules; the goal is reached when ANY rule passes.
// Values may contain {{placeholders}} and URL_CONTAINS / TEXT_VISIBLE values may be
// regular expressions written as /pattern/flags.
import { z } from 'zod';

export const CRITERIA_TYPES = ['URL_CONTAINS', 'TEXT_VISIBLE', 'ELEMENT_VISIBLE'] as const;
export type CriterionType = (typeof CRITERIA_TYPES)[number];

export const CriterionSchema = z.object({
  type: z.enum(CRITERIA_TYPES),
  value: z.string().trim().min(1, 'Enter a value').max(300),
});
export type Criterion = z.infer<typeof CriterionSchema>;

export const SuccessCriteriaSchema = z.array(CriterionSchema).min(1, 'Add at least one rule').max(5);
export type SuccessCriteria = z.infer<typeof SuccessCriteriaSchema>;

/** What the engine observed on the page, enough to evaluate every rule without a browser. */
export interface PageSnapshot {
  url: string;
  /** Visible text of the page (document.body.innerText). */
  visibleText: string;
  /** Result of checking each ELEMENT_VISIBLE selector, keyed by the selector after interpolation. */
  visibleSelectors?: Record<string, boolean>;
}

export interface CriteriaResult {
  met: boolean;
  /** The first rule that passed. */
  matched?: Criterion;
}

export function parseRegexLiteral(value: string): RegExp | null {
  const m = /^\/(.+)\/([gimsuy]*)$/s.exec(value.trim());
  if (!m) return null;
  try {
    return new RegExp(m[1]!, m[2]!.replace('g', ''));
  } catch {
    return null;
  }
}

function textMatches(haystack: string, needle: string): boolean {
  const re = parseRegexLiteral(needle);
  if (re) return re.test(haystack);
  return normalizeSpace(haystack).toLowerCase().includes(normalizeSpace(needle).toLowerCase());
}

function normalizeSpace(s: string) {
  return s.replace(/\s+/g, ' ').trim();
}

export function evaluateCriteria(criteria: SuccessCriteria, page: PageSnapshot): CriteriaResult {
  for (const rule of criteria) {
    if (evaluateCriterion(rule, page)) return { met: true, matched: rule };
  }
  return { met: false };
}

export function evaluateCriterion(rule: Criterion, page: PageSnapshot): boolean {
  switch (rule.type) {
    case 'URL_CONTAINS': {
      let target = page.url;
      try {
        const u = new URL(page.url);
        target = u.pathname + u.search + u.hash;
      } catch {
        // keep the raw string
      }
      return textMatches(target, rule.value) || textMatches(page.url, rule.value);
    }
    case 'TEXT_VISIBLE':
      return textMatches(page.visibleText, rule.value);
    case 'ELEMENT_VISIBLE':
      return page.visibleSelectors?.[rule.value] === true;
  }
}

/** Selectors the engine must check in the browser before calling evaluateCriteria. */
export function elementSelectors(criteria: SuccessCriteria): string[] {
  return criteria.filter((c) => c.type === 'ELEMENT_VISIBLE').map((c) => c.value);
}

/** Plain-language description for the persona prompt. */
export function describeCriteria(criteria: SuccessCriteria): string {
  const parts = criteria.map((c) => {
    const re = parseRegexLiteral(c.value);
    const shown = re ? `text matching ${c.value}` : `"${c.value}"`;
    switch (c.type) {
      case 'URL_CONTAINS':
        return `the page address contains ${shown}`;
      case 'TEXT_VISIBLE':
        return re ? `the page shows ${shown}` : `the page shows the text ${shown}`;
      case 'ELEMENT_VISIBLE':
        return `the page shows an element matching ${c.value}`;
    }
  });
  return parts.join(', or ');
}

/** Replace {{name}} placeholders. Unknown placeholders are left as they are. */
export function interpolate(template: string, vars: Record<string, string | number | undefined>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, key: string) => {
    const v = vars[key];
    return v === undefined || v === '' ? whole : String(v);
  });
}

export function placeholdersIn(template: string): string[] {
  const out = new Set<string>();
  for (const m of template.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) out.add(m[1]!);
  return [...out];
}

export function interpolateCriteria(criteria: SuccessCriteria, vars: Record<string, string | number | undefined>) {
  return criteria.map((c) => ({ ...c, value: interpolate(c.value, vars) }));
}
