// HMAC-SHA256 signatures for outgoing webhooks: X-FrictionLens-Signature: t=<unix>,v1=<hex>
// The signed string is `${t}.${rawBody}`, like Stripe's scheme, so receivers can reject replays.
import { hmacHex, safeEqual } from './crypto';

export const SIGNATURE_HEADER = 'X-FrictionLens-Signature';
export const EVENT_HEADER = 'X-FrictionLens-Event';
export const DELIVERY_HEADER = 'X-FrictionLens-Delivery';

export function signWebhookPayload(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${hmacHex(secret, `${timestamp}.${body}`)}`;
}

export function parseSignatureHeader(header: string): { timestamp: number; signatures: string[] } | null {
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.trim().split('=', 2);
    if (!k || !v) continue;
    if (k === 't') timestamp = Number(v);
    else if (k === 'v1') signatures.push(v);
  }
  if (timestamp === null || !Number.isFinite(timestamp) || !signatures.length) return null;
  return { timestamp, signatures };
}

export function verifyWebhookSignature(
  secret: string,
  body: string,
  header: string | null | undefined,
  { toleranceSeconds = 300, now = Date.now() }: { toleranceSeconds?: number; now?: number } = {},
): boolean {
  if (!header) return false;
  const parsed = parseSignatureHeader(header);
  if (!parsed) return false;
  if (Math.abs(Math.floor(now / 1000) - parsed.timestamp) > toleranceSeconds) return false;
  const expected = hmacHex(secret, `${parsed.timestamp}.${body}`);
  return parsed.signatures.some((s) => safeEqual(s, expected));
}

/** Delay before retry n (1-based) of a failed delivery: 30s, 2m, 8m. */
export function webhookRetryDelayMs(attempt: number): number {
  return 30_000 * 4 ** Math.max(0, attempt - 1);
}
