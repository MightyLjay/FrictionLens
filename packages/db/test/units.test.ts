// Pure helpers in @fl/db that need no database.
import { describe, expect, it } from 'vitest';
import { detectLogoType, maskCredentialUsername } from '../src/services/org-settings';
import { normalizeBaseUrl, slugify } from '../src/services';
import { rollPeriod } from '../src/services/usage';

describe('logo type detection', () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(16).fill(0)]);
  it('recognizes PNG, JPEG and WebP by their first bytes', () => {
    expect(detectLogoType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('png');
    expect(detectLogoType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpg');
    expect(detectLogoType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe('webp');
  });

  it('rejects SVG, GIF, HTML and truncated files whatever their name', () => {
    expect(detectLogoType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(detectLogoType(new TextEncoder().encode('GIF89a......'))).toBeNull();
    expect(detectLogoType(new TextEncoder().encode('<!doctype html>'))).toBeNull();
    expect(detectLogoType(new Uint8Array([0x89, 0x50]))).toBeNull();
    expect(detectLogoType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x41, 0x56, 0x49, 0x20]))).toBeNull();
  });
});

describe('usage periods', () => {
  it('rolls a stale period forward past now, one month at a time', () => {
    expect(rollPeriod(new Date('2026-09-15T00:00:00Z'), new Date('2026-12-10T00:00:00Z')).toISOString()).toBe('2026-12-15T00:00:00.000Z');
    expect(rollPeriod(new Date('2026-12-15T00:00:00Z'), new Date('2026-12-10T00:00:00Z')).toISOString()).toBe('2026-12-15T00:00:00.000Z');
    expect(rollPeriod(new Date('2026-12-10T00:00:00Z'), new Date('2026-12-10T00:00:00Z')).toISOString()).toBe('2027-01-10T00:00:00.000Z');
  });
});

describe('small helpers', () => {
  it('normalizes site URLs and slugs', () => {
    expect(normalizeBaseUrl('https://Shop.Example.com/')).toBe('https://shop.example.com');
    expect(slugify('Acme Widgets, Inc.')).toBe('acme-widgets-inc');
  });

  it('masks saved usernames and card numbers', () => {
    expect(maskCredentialUsername('TEST_CARD', '4242424242424242')).not.toContain('42424242');
  });
});
