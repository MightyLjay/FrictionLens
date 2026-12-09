import { describe, expect, it } from 'vitest';
import { hmacHex } from '../src/server/crypto';
import { parseSignatureHeader, signWebhookPayload, verifyWebhookSignature, webhookRetryDelayMs } from '../src/server/webhook-signing';

const secret = 'whsec_test_secret';
const body = JSON.stringify({ event: 'batch.completed', batchId: 'b1' });

describe('webhook signing', () => {
  it('signs `<t>.<body>` with HMAC-SHA256', () => {
    const header = signWebhookPayload(secret, body, 1_700_000_000);
    expect(header).toBe(`t=1700000000,v1=${hmacHex(secret, `1700000000.${body}`)}`);
    expect(header).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
  });

  it('verifies a fresh signature', () => {
    const now = Date.now();
    const header = signWebhookPayload(secret, body, Math.floor(now / 1000));
    expect(verifyWebhookSignature(secret, body, header, { now })).toBe(true);
  });

  it('rejects a changed body, a wrong secret or a missing header', () => {
    const now = Date.now();
    const header = signWebhookPayload(secret, body, Math.floor(now / 1000));
    expect(verifyWebhookSignature(secret, `${body} `, header, { now })).toBe(false);
    expect(verifyWebhookSignature('other', body, header, { now })).toBe(false);
    expect(verifyWebhookSignature(secret, body, null, { now })).toBe(false);
    expect(verifyWebhookSignature(secret, body, 'garbage', { now })).toBe(false);
  });

  it('rejects replays outside the tolerance', () => {
    const t = 1_700_000_000;
    const header = signWebhookPayload(secret, body, t);
    expect(verifyWebhookSignature(secret, body, header, { now: (t + 299) * 1000 })).toBe(true);
    expect(verifyWebhookSignature(secret, body, header, { now: (t + 301) * 1000 })).toBe(false);
  });

  it('accepts any of several v1 signatures (secret rotation)', () => {
    const t = 1_700_000_000;
    const good = hmacHex(secret, `${t}.${body}`);
    expect(verifyWebhookSignature(secret, body, `t=${t},v1=${'0'.repeat(64)},v1=${good}`, { now: t * 1000 })).toBe(true);
    expect(parseSignatureHeader(`t=${t}, v1=a, v1=b`)).toEqual({ timestamp: t, signatures: ['a', 'b'] });
    expect(parseSignatureHeader('v1=a')).toBeNull();
  });

  it('backs off 30 s, 2 min and 8 min between attempts', () => {
    expect([1, 2, 3].map(webhookRetryDelayMs)).toEqual([30_000, 120_000, 480_000]);
  });
});
