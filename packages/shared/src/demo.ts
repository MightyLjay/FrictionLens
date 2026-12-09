// The bundled demo shop (section 12): the local demo organization and how findings map to
// the 8 planted flaws, used by `pnpm flaws:check`, the demo seed and the tests.
import type { FindingCategory, RunStatus } from './enums';

/** Owner of the "Pinecrest Demo" organization created by the CLIs and `pnpm seed:demo`. */
export const DEMO_OWNER_EMAIL = 'demo-owner@frictionlens.app';

/** Live-demo visitors (DEMO_MODE) get throwaway accounts at this reserved domain, so no email is ever sent to them. */
export const DEMO_VISITOR_EMAIL_DOMAIN = 'visitors.frictionlens.invalid';

export function isDemoVisitorEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith(`@${DEMO_VISITOR_EMAIL_DOMAIN}`);
}

/** The acceptance run from section 12: 6 built-in personas × these 3 journeys. */
export const DEMO_ACCEPTANCE_PERSONAS = ['margaret', 'kenji', 'priya', 'alex', 'sam', 'jordan'] as const;
export const KEYBOARD_PERSONA_SLUG = 'alex';
export const REQUIRED_FLAWS_DETECTED = 6;

export interface DemoFlaw {
  n: number;
  key: string;
  label: string;
  expected: string;
}

export const DEMO_FLAWS: DemoFlaw[] = [
  { n: 1, key: 'hiddenFee', label: 'A $7.99 handling fee appears only on the review step', expected: 'UNEXPECTED_COST, HIGH' },
  { n: 2, key: 'lowContrast', label: 'Light grey "Proceed" button text on white', expected: 'ACCESSIBILITY, MEDIUM' },
  { n: 3, key: 'mobileSearch', label: 'On mobile, search is hidden behind an unlabeled icon', expected: 'MOBILE_LAYOUT or CONFUSING_COPY, HIGH' },
  { n: 4, key: 'passwordRules', label: 'Password rules appear only after a failed submit', expected: 'FORM_VALIDATION, HIGH' },
  { n: 5, key: 'unlabeledIcons', label: 'Cart and account icons have no text or aria-label', expected: 'ACCESSIBILITY, MEDIUM' },
  { n: 6, key: 'heavyHero', label: 'The hero image is a 4 MB uncompressed PNG', expected: 'PERFORMANCE, MEDIUM' },
  { n: 7, key: 'noFocus', label: 'Focus outlines removed everywhere', expected: 'ACCESSIBILITY, HIGH' },
  { n: 8, key: 'hiddenReturns', label: 'Return policy linked only as "T&Cs §7"', expected: 'MISSING_INFO, MEDIUM' },
];

export interface FindingForFlawCheck {
  category: FindingCategory;
  title: string;
  description: string;
  pageUrl: string;
  evidence?: unknown;
}

function haystack(f: FindingForFlawCheck): string {
  let evidence = '';
  try {
    evidence = f.evidence == null ? '' : JSON.stringify(f.evidence);
  } catch {
    evidence = '';
  }
  return `${f.title}\n${f.description}\n${evidence}`;
}

type Matcher = (f: FindingForFlawCheck, text: string) => boolean;

const MATCHERS: Record<number, Matcher> = {
  1: (f, t) => f.category === 'UNEXPECTED_COST' || (/handling fee|surprise fee|extra fee/i.test(t) && /review|checkout/i.test(`${f.pageUrl} ${t}`)),
  2: (f, t) => f.category === 'ACCESSIBILITY' && /contrast/i.test(t),
  3: (f, t) =>
    /search/i.test(t) &&
    (f.category === 'MOBILE_LAYOUT' ||
      f.category === 'CONFUSING_COPY' ||
      (f.category === 'ACCESSIBILITY' && /button-name|discernible|unlabel|no label|icon/i.test(t))),
  4: (f, t) => f.category === 'FORM_VALIDATION' || (/password/i.test(t) && /invalid input|rules|requirement/i.test(t)),
  5: (f, t) =>
    f.category === 'ACCESSIBILITY' &&
    (/link-name|links must have discernible text/i.test(t) || (/\b(cart|account)\b/i.test(t) && /label|discernible|icon|no text/i.test(t))),
  6: (f, t) => f.category === 'PERFORMANCE' && /hero|image|\bMB\b|LCP|main content takes/i.test(t),
  7: (f, t) => /focus/i.test(t) && ['ACCESSIBILITY', 'BROKEN_FLOW', 'DEAD_END'].includes(f.category),
  8: (f, t) => (f.category === 'MISSING_INFO' && /return/i.test(t)) || /T&Cs/i.test(t),
};

export interface FlawDetection {
  flaw: DemoFlaw;
  detected: boolean;
  findings: string[];
}

/** Which of the 8 planted flaws the findings cover (a finding may cover more than one). */
export function detectDemoFlaws(findings: FindingForFlawCheck[]): FlawDetection[] {
  return DEMO_FLAWS.map((flaw) => {
    const matcher = MATCHERS[flaw.n]!;
    const titles = findings.filter((f) => matcher(f, haystack(f))).map((f) => f.title);
    return { flaw, detected: titles.length > 0, findings: titles };
  });
}

export interface FlawCheckVerdict {
  detected: number;
  enabled: number;
  keyboardFailedCheckout: boolean | null;
  passed: boolean;
  problems: string[];
}

/**
 * Section 12 acceptance: at least 6 of the 8 flaws detected (counting only flaws that are
 * switched on), and the keyboard-only persona fails "Reach checkout" because of flaw 7.
 */
export function flawCheckVerdict(
  detections: FlawDetection[],
  enabledFlaws: number[],
  keyboardCheckoutStatus: RunStatus | null,
): FlawCheckVerdict {
  const enabled = detections.filter((d) => enabledFlaws.includes(d.flaw.n));
  const detected = enabled.filter((d) => d.detected).length;
  const required = Math.min(REQUIRED_FLAWS_DETECTED, enabled.length);
  const problems: string[] = [];
  if (detected < required) problems.push(`Only ${detected} of ${enabled.length} enabled flaws were detected (need ${required}).`);
  const focusOn = enabledFlaws.includes(7);
  const keyboardFailedCheckout =
    keyboardCheckoutStatus == null ? null : keyboardCheckoutStatus === 'ABANDONED' || keyboardCheckoutStatus === 'BLOCKED';
  if (focusOn) {
    if (keyboardFailedCheckout === null) problems.push('The keyboard-only persona did not run "Reach checkout".');
    else if (!keyboardFailedCheckout) problems.push(`The keyboard-only persona's checkout ended ${keyboardCheckoutStatus}, expected it to fail on flaw 7.`);
    else if (!detections.find((d) => d.flaw.n === 7)?.detected) problems.push('The keyboard-only persona failed checkout, but no finding points at the missing focus outline (flaw 7).');
  }
  return { detected, enabled: enabled.length, keyboardFailedCheckout, passed: problems.length === 0, problems };
}
