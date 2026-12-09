import { describe, expect, it } from 'vitest';
import { elementKey, findingFingerprint, findSimilarFinding, jaccard, normalizeMessage, normalizePath, titleTokens } from '../src/server/fingerprint';

describe('normalizePath', () => {
  it('replaces ids and drops query strings and hashes', () => {
    expect(normalizePath('https://shop.test/Orders/12345?tab=1#x')).toBe('/orders/:id');
    expect(normalizePath('https://shop.test/u/0b9e8f1c-1d2e-4f5a-9b8c-7d6e5f4a3b2c/edit')).toBe('/u/:id/edit');
    expect(normalizePath('https://shop.test/r/deadbeefdeadbeef00')).toBe('/r/:id');
    expect(normalizePath('https://shop.test/p/cm4abcdefghijklmnop12345')).toBe('/p/:id');
    expect(normalizePath('https://shop.test/product/linen-shirt')).toBe('/product/linen-shirt');
    expect(normalizePath('https://shop.test/')).toBe('/');
  });
});

describe('normalizeMessage', () => {
  it('ignores urls, ids and numbers', () => {
    expect(normalizeMessage('Failed to load https://cdn.test/a.js (status 404) id=abcdef0123')).toBe(normalizeMessage('Failed to load https://cdn.test/b.js (status 500) id=0123abcdef'));
  });
});

describe('findingFingerprint', () => {
  const base = { category: 'ACCESSIBILITY', pageUrl: 'https://shop.test/product/1', title: 'Low contrast button' };

  it('is stable across ids in the URL and query strings', () => {
    expect(findingFingerprint(base)).toBe(findingFingerprint({ ...base, pageUrl: 'https://shop.test/product/2?utm=x' }));
  });

  it('groups AI findings by element when one is given', () => {
    const a = findingFingerprint({ ...base, element: { role: 'button', name: 'Proceed' }, title: 'Proceed button is hard to read' });
    const b = findingFingerprint({ ...base, element: { role: 'Button', name: ' proceed ' }, title: 'Cannot see the proceed button' });
    expect(a).toBe(b);
  });

  it('groups automatic findings by rule and target', () => {
    const rule = { ...base, ruleId: 'axe:color-contrast', target: '#proceed' };
    expect(findingFingerprint(rule)).toBe(findingFingerprint({ ...rule, title: 'Different words' }));
    expect(findingFingerprint(rule)).not.toBe(findingFingerprint({ ...rule, target: '#other' }));
  });

  it('ignores the page for site-wide problems', () => {
    const wide = { ...base, siteWide: true, ruleId: 'focus-visible' };
    expect(findingFingerprint(wide)).toBe(findingFingerprint({ ...wide, pageUrl: 'https://shop.test/cart' }));
  });

  it('separates categories and pages', () => {
    expect(findingFingerprint(base)).not.toBe(findingFingerprint({ ...base, category: 'CONFUSING_COPY' }));
    expect(findingFingerprint(base)).not.toBe(findingFingerprint({ ...base, pageUrl: 'https://shop.test/cart' }));
  });
});

describe('similar AI findings (deduplication)', () => {
  const existing = [
    { id: 'f1', category: 'UNEXPECTED_COST', pageUrl: 'https://shop.test/checkout/review', title: 'Surprise handling fee on the review step', source: 'AI' as const },
    { id: 'f2', category: 'ACCESSIBILITY', pageUrl: 'https://shop.test/', title: 'Icons have no labels', elementKey: 'link:', source: 'AI' as const },
    { id: 'f3', category: 'UNEXPECTED_COST', pageUrl: 'https://shop.test/checkout/review', title: 'Surprise handling fee', source: 'AUTOMATIC' as const },
  ];

  it('matches a reworded title on the same page and category', () => {
    expect(findSimilarFinding(existing, { category: 'UNEXPECTED_COST', pageUrl: 'https://shop.test/checkout/review?x=1', title: 'A surprise handling fee appears on review' })?.id).toBe('f1');
  });

  it('matches by element even with a different title', () => {
    expect(findSimilarFinding(existing, { category: 'ACCESSIBILITY', pageUrl: 'https://shop.test/', title: 'Cart is a mystery', elementKey: 'link:' })?.id).toBe('f2');
  });

  it('does not match other categories, pages, unrelated titles or automatic findings', () => {
    expect(findSimilarFinding(existing, { category: 'MISSING_INFO', pageUrl: 'https://shop.test/checkout/review', title: 'Surprise handling fee' })).toBeUndefined();
    expect(findSimilarFinding(existing, { category: 'UNEXPECTED_COST', pageUrl: 'https://shop.test/cart', title: 'Surprise handling fee' })).toBeUndefined();
    expect(findSimilarFinding(existing, { category: 'UNEXPECTED_COST', pageUrl: 'https://shop.test/checkout/review', title: 'Shipping costs are not explained' })).toBeUndefined();
  });

  it('tokenizes titles without stopwords or plural endings', () => {
    expect(titleTokens('The buttons are confusing')).toEqual(['button', 'confus']);
    expect(jaccard(['a', 'b'], ['b', 'c'])).toBeCloseTo(1 / 3);
    expect(jaccard([], [])).toBe(1);
    expect(elementKey({ role: '', name: '' })).toBeNull();
  });
});
