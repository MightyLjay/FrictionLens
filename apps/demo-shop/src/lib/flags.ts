// The 8 planted flaws from section 12. Each one is switched by env at request time:
// DEMO_FLAWS ("all", "none" or a list such as "1,3,7") with per-flaw FLAW_* overrides.
export const FLAWS = [
  { n: 1, key: 'hiddenFee', env: 'FLAW_HIDDEN_FEE', label: 'A $7.99 handling fee appears only on the review step' },
  { n: 2, key: 'lowContrast', env: 'FLAW_LOW_CONTRAST', label: '"Proceed" button with light grey text on white' },
  { n: 3, key: 'mobileSearch', env: 'FLAW_MOBILE_SEARCH', label: 'On mobile, search is hidden behind an unlabeled icon' },
  { n: 4, key: 'passwordRules', env: 'FLAW_PASSWORD_RULES', label: 'Password rules appear only after a failed submit, as "Invalid input"' },
  { n: 5, key: 'unlabeledIcons', env: 'FLAW_UNLABELED_ICONS', label: 'Cart and account icons have no text and no aria-label' },
  { n: 6, key: 'heavyHero', env: 'FLAW_HEAVY_HERO', label: 'The hero image is a 4 MB uncompressed PNG' },
  { n: 7, key: 'noFocus', env: 'FLAW_NO_FOCUS', label: 'Focus outlines removed everywhere with outline: none' },
  { n: 8, key: 'hiddenReturns', env: 'FLAW_HIDDEN_RETURNS', label: 'The return policy is linked only as "T&Cs §7" in the footer' },
] as const;

export type FlawKey = (typeof FLAWS)[number]['key'];

function parseSwitch(value: string | undefined): boolean | null {
  const v = value?.trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'on' || v === 'yes') return true;
  if (v === '0' || v === 'false' || v === 'off' || v === 'no') return false;
  return null;
}

export function flawOn(key: FlawKey): boolean {
  const flaw = FLAWS.find((f) => f.key === key);
  if (!flaw) return false;
  const override = parseSwitch(process.env[flaw.env]);
  if (override !== null) return override;
  const list = (process.env.DEMO_FLAWS ?? 'all').trim().toLowerCase();
  if (list === '' || list === 'all') return true;
  if (list === 'none') return false;
  return list
    .split(/[\s,]+/)
    .filter(Boolean)
    .includes(String(flaw.n));
}

export function activeFlaws(): { n: number; key: FlawKey; label: string; on: boolean }[] {
  return FLAWS.map((f) => ({ n: f.n, key: f.key, label: f.label, on: flawOn(f.key) }));
}
