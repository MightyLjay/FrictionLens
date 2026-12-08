// Delivers one webhook event, signed with HMAC-SHA256 (X-FrictionLens-Signature). Failed
// deliveries throw so the queue retries them with exponential backoff.
import { prisma } from '@fl/db';
import {
  assertSafeTarget,
  decryptSecret,
  DELIVERY_HEADER,
  EVENT_HEADER,
  SIGNATURE_HEADER,
  signWebhookPayload,
} from '@fl/shared/server';
import { BOT_UA_SUFFIX } from '@fl/shared';

export class PermanentDeliveryError extends Error {}

/** The webhook secret is stored encrypted; older rows may hold it in plain text. */
export function webhookSecret(stored: string): string {
  return stored.startsWith('v1.') ? decryptSecret(stored) : stored;
}

export async function deliverWebhook(deliveryId: string, attempt: number, isLastAttempt: boolean): Promise<void> {
  const delivery = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { webhook: true } });
  if (!delivery || delivery.status === 'SUCCEEDED') return;
  if (!delivery.webhook.enabled) {
    await prisma.webhookDelivery.update({ where: { id: delivery.id }, data: { status: 'FAILED', error: 'Webhook disabled', attempts: attempt } });
    return;
  }

  const body = JSON.stringify(delivery.payload);
  let status: number | null = null;
  let error: string | null = null;
  try {
    await assertSafeTarget(delivery.webhook.url);
    const res = await fetch(delivery.webhook.url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'content-type': 'application/json',
        'user-agent': `FrictionLens-Webhooks (${BOT_UA_SUFFIX})`,
        [SIGNATURE_HEADER]: signWebhookPayload(webhookSecret(delivery.webhook.secret), body),
        [EVENT_HEADER]: delivery.event,
        [DELIVERY_HEADER]: delivery.id,
      },
      body,
    });
    status = res.status;
    if (!res.ok) error = `HTTP ${res.status}`;
  } catch (err) {
    error = (err as Error).message.slice(0, 500);
  }

  const now = new Date();
  const ok = !error;
  await prisma.webhookDelivery.update({
    where: { id: delivery.id },
    data: {
      attempts: attempt,
      responseStatus: status,
      error,
      status: ok ? 'SUCCEEDED' : isLastAttempt ? 'FAILED' : 'PENDING',
      deliveredAt: ok ? now : null,
    },
  });
  await prisma.webhook.update({ where: { id: delivery.webhookId }, data: { lastDeliveryAt: now, lastDeliveryStatus: status } });
  if (!ok) throw new Error(`Webhook delivery failed: ${error}`);
}
