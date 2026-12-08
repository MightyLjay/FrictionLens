// Organization API keys: "fl_" + 40 random characters. Only a SHA-256 hash is stored.
import { randomAlphanumeric, sha256Hex } from './crypto';

export const API_KEY_PREFIX = 'fl_';

export function generateApiKey(): { key: string; hashedKey: string; prefix: string } {
  const key = `${API_KEY_PREFIX}${randomAlphanumeric(40)}`;
  return { key, hashedKey: hashApiKey(key), prefix: key.slice(0, 10) };
}

export function hashApiKey(key: string): string {
  return sha256Hex(key.trim());
}

export function looksLikeApiKey(value: string): boolean {
  return /^fl_[A-Za-z0-9]{40}$/.test(value.trim());
}

export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}
