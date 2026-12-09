import { describe, expect, it } from 'vitest';
import {
  AgentDecisionSchema,
  CreateBatchInputSchema,
  CreateSiteInputSchema,
  JourneyInputSchema,
  MergedFindingsSchema,
  normalizeKey,
  SiteSettingsInputSchema,
} from '../src/schemas';

const decision = {
  observation: 'A product grid with a search box.',
  thought: 'I will search for a lamp.',
  feeling: 'calm',
  confusion: 2,
  action: { type: 'click', targetId: 4, reason: 'Open the search' },
};

describe('AgentDecisionSchema (validates every model answer)', () => {
  it('accepts a well-formed decision and defaults findings', () => {
    const parsed = AgentDecisionSchema.parse(decision);
    expect(parsed.findings).toEqual([]);
  });

  it('requires a target for click and select, and text for type', () => {
    expect(AgentDecisionSchema.safeParse({ ...decision, action: { type: 'click', reason: '' } }).success).toBe(false);
    expect(AgentDecisionSchema.safeParse({ ...decision, action: { type: 'type', targetId: 3, reason: '' } }).success).toBe(false);
    expect(AgentDecisionSchema.safeParse({ ...decision, action: { type: 'type', targetId: 3, text: 'lamp', reason: '' } }).success).toBe(true);
  });

  it('accepts only allowed keys, in any spelling', () => {
    expect(AgentDecisionSchema.safeParse({ ...decision, action: { type: 'press_key', key: 'shift + tab', reason: '' } }).success).toBe(true);
    expect(AgentDecisionSchema.safeParse({ ...decision, action: { type: 'press_key', key: 'Control+W', reason: '' } }).success).toBe(false);
    expect(normalizeKey('esc')).toBe('Escape');
    expect(normalizeKey('return')).toBe('Enter');
  });

  it('rejects confusion outside 0-10, unknown feelings and too many findings', () => {
    expect(AgentDecisionSchema.safeParse({ ...decision, confusion: 11 }).success).toBe(false);
    expect(AgentDecisionSchema.safeParse({ ...decision, confusion: 2.5 }).success).toBe(false);
    expect(AgentDecisionSchema.safeParse({ ...decision, feeling: 'angry' }).success).toBe(false);
    const finding = { category: 'ACCESSIBILITY', severity: 'HIGH', title: 'No focus', description: 'Cannot see focus', suggestedFix: 'Add outlines' };
    expect(AgentDecisionSchema.safeParse({ ...decision, findings: Array(5).fill(finding) }).success).toBe(true);
    expect(AgentDecisionSchema.safeParse({ ...decision, findings: Array(6).fill(finding) }).success).toBe(false);
    expect(AgentDecisionSchema.safeParse({ ...decision, findings: [{ ...finding, severity: 'URGENT' }] }).success).toBe(false);
  });

  it('validates the merge model output', () => {
    expect(MergedFindingsSchema.safeParse({ findings: [{ sourceIds: [], title: 't', description: 'd', category: 'ACCESSIBILITY', severity: 'LOW', suggestedFix: 'f' }] }).success).toBe(false);
  });
});

describe('API and form inputs', () => {
  it('adds https:// to bare site URLs and rejects other schemes', () => {
    expect(CreateSiteInputSchema.parse({ name: 'Shop', baseUrl: 'shop.example.com' }).baseUrl).toBe('https://shop.example.com');
    expect(CreateSiteInputSchema.parse({ name: 'Shop', baseUrl: 'http://localhost:3002' })).toMatchObject({ siteType: 'ECOMMERCE', environment: 'PRODUCTION' });
    expect(CreateSiteInputSchema.safeParse({ name: 'Shop', baseUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(CreateSiteInputSchema.safeParse({ name: '', baseUrl: 'shop.example.com' }).success).toBe(false);
  });

  it('checks allowed domains and wildcard patterns', () => {
    const base = { name: 'Shop', environment: 'STAGING', siteType: 'SAAS', monthlyVisitors: '', conversionRate: '2.5', averageOrderValue: null, currency: 'usd', country: 'us' };
    const ok = SiteSettingsInputSchema.parse({ ...base, allowedDomains: ['checkout.stripe.com', '*.paypal.com'], verifiedWildcard: '*.preview.example.com' });
    expect(ok).toMatchObject({ monthlyVisitors: null, conversionRate: 2.5, currency: 'USD', country: 'US' });
    expect(SiteSettingsInputSchema.safeParse({ ...base, allowedDomains: ['https://evil.test/path'] }).success).toBe(false);
    expect(SiteSettingsInputSchema.safeParse({ ...base, allowedDomains: [], verifiedWildcard: 'example.com' }).success).toBe(false);
  });

  it('normalizes journeys', () => {
    const j = JourneyInputSchema.parse({ name: 'Buy', goal: 'Buy a lamp', startPath: 'shop', successCriteria: [{ type: 'URL_CONTAINS', value: '/thanks' }] });
    expect(j).toMatchObject({ startPath: '/shop', stopBeforePayment: true, maxSteps: 30 });
    expect(JourneyInputSchema.safeParse({ ...j, maxSteps: 100 }).success).toBe(false);
  });

  it('validates batch requests from the REST API', () => {
    expect(CreateBatchInputSchema.parse({})).toEqual({});
    expect(CreateBatchInputSchema.safeParse({ commitSha: 'abc' }).success).toBe(false);
    expect(CreateBatchInputSchema.safeParse({ commitSha: 'a1b2c3d' }).success).toBe(true);
    expect(CreateBatchInputSchema.safeParse({ targetUrlOverride: 'not a url' }).success).toBe(false);
    expect(CreateBatchInputSchema.safeParse({ personaIds: Array(21).fill('p') }).success).toBe(false);
  });
});
