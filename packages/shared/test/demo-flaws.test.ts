import { describe, expect, it } from 'vitest';
import { DEMO_FLAWS, detectDemoFlaws, flawCheckVerdict, type FindingForFlawCheck } from '../src/demo';

const f = (category: FindingForFlawCheck['category'], title: string, extra: Partial<FindingForFlawCheck> = {}): FindingForFlawCheck => ({
  category,
  title,
  description: '',
  pageUrl: 'http://localhost:3002/',
  ...extra,
});

/** One realistic finding per planted flaw, worded the way the persona model or the automatic checks write them. */
const ONE_PER_FLAW: FindingForFlawCheck[] = [
  f('UNEXPECTED_COST', 'A $7.99 handling fee appears only on the review step', { pageUrl: 'http://localhost:3002/checkout/review' }),
  f('ACCESSIBILITY', 'Elements must meet minimum color contrast ratio thresholds', { evidence: { ruleId: 'axe:color-contrast' } }),
  f('MOBILE_LAYOUT', 'On a phone, search is hidden behind an unlabeled icon'),
  f('FORM_VALIDATION', 'Sign-up only says "Invalid input" when the password is rejected'),
  f('ACCESSIBILITY', 'The account and cart icons have no labels', { description: 'Links must have discernible text' }),
  f('PERFORMANCE', 'The main content takes 6.1 s to appear (LCP)', { description: 'The hero image is 4.2 MB' }),
  f('ACCESSIBILITY', 'Keyboard focus is invisible'),
  f('MISSING_INFO', 'The return policy is only linked as "T&Cs §7"'),
];

describe('demo shop flaw matcher', () => {
  it('maps each typical finding to its flaw', () => {
    const detections = detectDemoFlaws(ONE_PER_FLAW);
    expect(detections.map((d) => d.detected)).toEqual(Array(8).fill(true));
    expect(detections.map((d) => d.flaw.n)).toEqual(DEMO_FLAWS.map((d) => d.n));
  });

  it('does not count unrelated findings', () => {
    const detections = detectDemoFlaws([f('TRUST_CONCERN', 'The about page has no street address'), f('ACCESSIBILITY', 'Images must have alternate text')]);
    expect(detections.filter((d) => d.detected)).toEqual([]);
  });

  it('requires 6 of the enabled flaws and the keyboard persona failing checkout', () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8];
    const six = detectDemoFlaws(ONE_PER_FLAW.filter((_, i) => i !== 0 && i !== 1));
    expect(flawCheckVerdict(six, all, 'ABANDONED')).toMatchObject({ detected: 6, passed: true, keyboardFailedCheckout: true });

    const five = detectDemoFlaws(ONE_PER_FLAW.slice(3));
    expect(flawCheckVerdict(five, all, 'ABANDONED').passed).toBe(false);

    const everything = detectDemoFlaws(ONE_PER_FLAW);
    expect(flawCheckVerdict(everything, all, 'COMPLETED')).toMatchObject({ passed: false, keyboardFailedCheckout: false });
    expect(flawCheckVerdict(everything, all, null).problems).toContain('The keyboard-only persona did not run "Reach checkout".');
  });

  it('only counts flaws that are switched on', () => {
    const detections = detectDemoFlaws(ONE_PER_FLAW.slice(0, 2));
    // Two flaws enabled and both found: the requirement drops to 2, and flaw 7 is off.
    expect(flawCheckVerdict(detections, [1, 2], null)).toMatchObject({ detected: 2, enabled: 2, passed: true });
  });
});
