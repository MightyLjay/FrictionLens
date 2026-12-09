// The planted flaws (section 12) switch on and off as documented, and the store maths is right.
import { afterEach, describe, expect, it } from 'vitest';
import { passwordProblems } from '../src/lib/accounts';
import { activeFlaws, flawOn } from '../src/lib/flags';
import { computeTotals, HANDLING_FEE, parseCart, serializeCart, STANDARD_SHIPPING, type CartLine } from '../src/lib/store';

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe('flaw switches', () => {
  it('turns every flaw on by default and none with DEMO_FLAWS=none', () => {
    delete process.env.DEMO_FLAWS;
    expect(activeFlaws().every((f) => f.on)).toBe(true);
    process.env.DEMO_FLAWS = 'none';
    expect(activeFlaws().some((f) => f.on)).toBe(false);
  });

  it('accepts a numbered list and per-flaw overrides', () => {
    process.env.DEMO_FLAWS = '1, 7';
    expect(flawOn('hiddenFee')).toBe(true);
    expect(flawOn('noFocus')).toBe(true);
    expect(flawOn('heavyHero')).toBe(false);
    process.env.FLAW_HIDDEN_FEE = 'off';
    process.env.FLAW_HEAVY_HERO = 'on';
    expect(flawOn('hiddenFee')).toBe(false);
    expect(flawOn('heavyHero')).toBe(true);
  });
});

describe('totals', () => {
  const lines: CartLine[] = [{ slug: 'mug', qty: 2, product: { slug: 'mug', name: 'Mug', price: 1800 }, lineTotal: 3600 } as unknown as CartLine];

  it('adds the handling fee only on the review step while flaw 1 is on', () => {
    process.env.DEMO_FLAWS = 'all';
    expect(computeTotals(lines, 'standard', 'cart').handling).toBe(0);
    expect(computeTotals(lines, 'standard', 'shipping').handling).toBe(0);
    const review = computeTotals(lines, 'standard', 'review');
    expect(review.handling).toBe(HANDLING_FEE);
    expect(review.total).toBe(3600 + STANDARD_SHIPPING + HANDLING_FEE);
    process.env.DEMO_FLAWS = 'none';
    expect(computeTotals(lines, 'standard', 'review').handling).toBe(0);
  });

  it('round-trips the cart cookie and ignores garbage', () => {
    const raw = [{ slug: 'enamel-camp-mug', qty: 2 }];
    expect(parseCart(serializeCart(raw))).toEqual(raw);
    expect(parseCart('not json')).toEqual([]);
    expect(parseCart(undefined)).toEqual([]);
  });
});

describe('password rules', () => {
  it('lists every missing rule', () => {
    expect(passwordProblems('short')).toHaveLength(3);
    expect(passwordProblems('long-enough-pass-1')).toEqual([]);
  });
});
