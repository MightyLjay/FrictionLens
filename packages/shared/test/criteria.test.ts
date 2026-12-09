import { describe, expect, it } from 'vitest';
import {
  describeCriteria,
  elementSelectors,
  evaluateCriteria,
  interpolate,
  interpolateCriteria,
  parseRegexLiteral,
  placeholdersIn,
  SuccessCriteriaSchema,
} from '../src/criteria';

const page = { url: 'https://shop.example/account/welcome?ref=signup', visibleText: 'Welcome,   Ada!\nYour account is ready.' };

describe('success criteria', () => {
  it('matches URL_CONTAINS against the path, query and full URL', () => {
    expect(evaluateCriteria([{ type: 'URL_CONTAINS', value: '/account/welcome' }], page).met).toBe(true);
    expect(evaluateCriteria([{ type: 'URL_CONTAINS', value: 'ref=signup' }], page).met).toBe(true);
    expect(evaluateCriteria([{ type: 'URL_CONTAINS', value: 'shop.example' }], page).met).toBe(true);
    expect(evaluateCriteria([{ type: 'URL_CONTAINS', value: '/checkout' }], page).met).toBe(false);
  });

  it('matches TEXT_VISIBLE case-insensitively with collapsed whitespace', () => {
    expect(evaluateCriteria([{ type: 'TEXT_VISIBLE', value: 'welcome, ada' }], page).met).toBe(true);
    expect(evaluateCriteria([{ type: 'TEXT_VISIBLE', value: 'Order confirmed' }], page).met).toBe(false);
  });

  it('accepts /regex/flags values', () => {
    expect(evaluateCriteria([{ type: 'TEXT_VISIBLE', value: '/account is (ready|active)/i' }], page).met).toBe(true);
    expect(evaluateCriteria([{ type: 'URL_CONTAINS', value: '/\\/account\\/\\w+$/' }], { ...page, url: 'https://x.test/account/welcome' }).met).toBe(true);
    expect(parseRegexLiteral('/(unclosed/')).toBeNull();
    expect(parseRegexLiteral('plain text')).toBeNull();
    // The g flag is dropped so repeated test() calls stay stable.
    expect(parseRegexLiteral('/a/g')?.flags).toBe('');
  });

  it('uses the browser result for ELEMENT_VISIBLE', () => {
    const rules = [{ type: 'ELEMENT_VISIBLE' as const, value: '[data-testid=done]' }];
    expect(elementSelectors(rules)).toEqual(['[data-testid=done]']);
    expect(evaluateCriteria(rules, page).met).toBe(false);
    expect(evaluateCriteria(rules, { ...page, visibleSelectors: { '[data-testid=done]': true } }).met).toBe(true);
  });

  it('passes when any rule passes and reports the first match', () => {
    const result = evaluateCriteria(
      [
        { type: 'URL_CONTAINS', value: '/nope' },
        { type: 'TEXT_VISIBLE', value: 'account is ready' },
      ],
      page,
    );
    expect(result).toEqual({ met: true, matched: { type: 'TEXT_VISIBLE', value: 'account is ready' } });
  });

  it('validates between one and five rules', () => {
    expect(SuccessCriteriaSchema.safeParse([]).success).toBe(false);
    expect(SuccessCriteriaSchema.safeParse(Array(6).fill({ type: 'TEXT_VISIBLE', value: 'x' })).success).toBe(false);
    expect(SuccessCriteriaSchema.safeParse([{ type: 'TEXT_VISIBLE', value: '  ' }]).success).toBe(false);
    expect(SuccessCriteriaSchema.safeParse([{ type: 'NOPE', value: 'x' }]).success).toBe(false);
  });

  it('describes rules in plain language for the persona prompt', () => {
    expect(
      describeCriteria([
        { type: 'URL_CONTAINS', value: '/thanks' },
        { type: 'TEXT_VISIBLE', value: '/order #\\d+/' },
      ]),
    ).toBe('the page address contains "/thanks", or the page shows text matching /order #\\d+/');
  });
});

describe('placeholders', () => {
  it('fills known placeholders and leaves unknown ones', () => {
    expect(interpolate('Hi {{ firstName }}, {{missing}}', { firstName: 'Ada' })).toBe('Hi Ada, {{missing}}');
    expect(interpolate('{{email}}', { email: '' })).toBe('{{email}}');
    expect(placeholdersIn('{{a}} {{ b }} {{a}}')).toEqual(['a', 'b']);
    expect(interpolateCriteria([{ type: 'TEXT_VISIBLE', value: 'Welcome {{firstName}}' }], { firstName: 'Ada' })).toEqual([
      { type: 'TEXT_VISIBLE', value: 'Welcome Ada' },
    ]);
  });
});
