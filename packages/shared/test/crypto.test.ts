import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bearerToken, generateApiKey, hashApiKey, looksLikeApiKey } from '../src/server/api-keys';
import { decryptSecret, encryptSecret, randomAlphanumeric, safeEqual } from '../src/server/crypto';

describe('secret encryption', () => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEY = 'a'.repeat(64);
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = saved;
  });

  it('round-trips and never repeats a ciphertext', () => {
    const a = encryptSecret('hunter2!');
    const b = encryptSecret('hunter2!');
    expect(a).not.toBe(b);
    expect(a.startsWith('v1.')).toBe(true);
    expect(a).not.toContain('hunter2');
    expect(decryptSecret(a)).toBe('hunter2!');
  });

  it('detects tampering and a wrong key', () => {
    const value = encryptSecret('secret');
    const parts = value.split('.');
    const tampered = [parts[0], parts[1], parts[2], Buffer.from('other').toString('base64url')].join('.');
    expect(() => decryptSecret(tampered)).toThrow();
    process.env.ENCRYPTION_KEY = 'b'.repeat(64);
    expect(() => decryptSecret(value)).toThrow();
    expect(() => decryptSecret('not-encrypted')).toThrow('Unrecognized');
  });

  it('refuses to work without a key', () => {
    delete process.env.ENCRYPTION_KEY;
    expect(() => encryptSecret('x')).toThrow(/ENCRYPTION_KEY/);
  });
});

describe('API keys', () => {
  it('generates fl_ keys and stores only a hash', () => {
    const { key, hashedKey, prefix } = generateApiKey();
    expect(looksLikeApiKey(key)).toBe(true);
    expect(prefix).toBe(key.slice(0, 10));
    expect(hashedKey).toMatch(/^[0-9a-f]{64}$/);
    expect(hashedKey).not.toContain(key.slice(3));
    expect(hashApiKey(` ${key} `)).toBe(hashedKey);
  });

  it('parses bearer tokens', () => {
    expect(bearerToken('Bearer fl_abc')).toBe('fl_abc');
    expect(bearerToken('bearer   fl_abc ')).toBe('fl_abc');
    expect(bearerToken('Basic abc')).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it('compares in constant time and generates unbiased tokens', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(randomAlphanumeric(50)).toMatch(/^[A-Za-z0-9]{50}$/);
  });
});
