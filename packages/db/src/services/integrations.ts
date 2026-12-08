// API keys, outgoing webhooks and the Slack integration (section 10). All three need a plan
// feature (api, webhooks, slack) and the Admin role to change.
import {
  ApiKeyInputSchema,
  cheapestPlanWith,
  getPlanLimits,
  planHasFeature,
  SlackInputSchema,
  WebhookInputSchema,
  type PlanFeature,
} from '@fl/shared';
import {
  assertSafeTarget,
  decryptSecret,
  encryptionConfigured,
  encryptSecret,
  generateApiKey,
  getQueue,
  hashApiKey,
  looksLikeApiKey,
  postSlackMessage,
  randomToken,
} from '@fl/shared/server';
import type { ApiKey, Organization, SlackIntegration, Webhook, WebhookDelivery } from '../generated/prisma/client';
import { jsonValue } from '../json';
import { prisma } from '../index';
import { found, LimitError, requireRole, scoped, UnavailableError, ValidationError, type TenantContext } from '../tenant';
import { audit } from './common';

export const MAX_API_KEYS = 20;
export const MAX_WEBHOOKS = 10;
export const WEBHOOK_TEST_EVENT = 'webhook.test';

const FEATURE_LABELS: Record<PlanFeature, string> = {
  emailAlerts: 'Email alerts',
  slack: 'Slack alerts',
  api: 'The REST API',
  webhooks: 'Webhooks',
  githubAction: 'The GitHub Action',
  whiteLabel: 'White-label reports',
  pdfReports: 'PDF reports',
};

/** Throws LimitError (with the plan to upgrade to) unless the organization's plan includes `feature`. */
export async function requireFeature(organizationId: string, feature: PlanFeature): Promise<Organization> {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
  if (!planHasFeature(org.plan, feature)) {
    const upgradeTo = cheapestPlanWith(feature);
    throw new LimitError(`${FEATURE_LABELS[feature]} ${feature === 'api' ? 'is' : 'are'} included from the ${getPlanLimits(upgradeTo).name} plan.`, upgradeTo);
  }
  return org;
}

export function requireEncryption(): void {
  if (!encryptionConfigured()) {
    throw new UnavailableError('ENCRYPTION_KEY is not set on the server, so secrets cannot be stored. Run `pnpm bootstrap` or set it in .env.');
  }
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------

/** Creates a key. The raw key is returned once and never stored. */
export async function createApiKey(ctx: TenantContext, raw: unknown): Promise<{ apiKey: ApiKey; key: string }> {
  requireRole(ctx, 'ADMIN');
  await requireFeature(ctx.organizationId, 'api');
  const input = ApiKeyInputSchema.parse(raw);
  if ((await prisma.apiKey.count({ where: scoped(ctx) })) >= MAX_API_KEYS) {
    throw new ValidationError(`You can have up to ${MAX_API_KEYS} API keys. Revoke one you no longer use.`);
  }
  const { key, hashedKey, prefix } = generateApiKey();
  const apiKey = await prisma.apiKey.create({
    data: { organizationId: ctx.organizationId, name: input.name, hashedKey, prefix, createdById: ctx.userId },
  });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'api_key.created',
    targetType: 'ApiKey',
    targetId: apiKey.id,
    metadata: { name: apiKey.name, prefix },
  });
  return { apiKey, key };
}

export async function revokeApiKey(ctx: TenantContext, apiKeyId: string): Promise<void> {
  requireRole(ctx, 'ADMIN');
  const apiKey = found(await prisma.apiKey.findFirst({ where: scoped(ctx, { id: apiKeyId }) }), 'API key not found');
  await prisma.apiKey.delete({ where: { id: apiKey.id } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'api_key.revoked',
    targetType: 'ApiKey',
    targetId: apiKey.id,
    metadata: { name: apiKey.name, prefix: apiKey.prefix },
  });
}

export interface ApiKeyAuth {
  apiKey: ApiKey;
  org: Organization;
  /** API keys act with Member rights: start batches, read results, change finding status. */
  ctx: TenantContext;
}

/** Looks up a bearer key. Null when it is malformed or unknown. */
export async function authenticateApiKey(raw: string | null | undefined, now = new Date()): Promise<ApiKeyAuth | null> {
  if (!raw || !looksLikeApiKey(raw)) return null;
  const apiKey = await prisma.apiKey.findUnique({ where: { hashedKey: hashApiKey(raw) }, include: { organization: true } });
  if (!apiKey) return null;
  if (!apiKey.lastUsedAt || now.getTime() - apiKey.lastUsedAt.getTime() > 60_000) {
    await prisma.apiKey.update({ where: { id: apiKey.id }, data: { lastUsedAt: now } }).catch(() => undefined);
  }
  const { organization, ...key } = apiKey;
  return { apiKey: key, org: organization, ctx: { organizationId: apiKey.organizationId, userId: null, role: 'MEMBER' } };
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

function newWebhookSecret(): string {
  return `whsec_${randomToken(24)}`;
}

/** Creates a webhook. The signing secret is returned once; it is stored encrypted. */
export async function createWebhook(ctx: TenantContext, raw: unknown): Promise<{ webhook: Webhook; secret: string }> {
  requireRole(ctx, 'ADMIN');
  await requireFeature(ctx.organizationId, 'webhooks');
  requireEncryption();
  const input = WebhookInputSchema.parse(raw);
  await assertSafeTarget(input.url);
  if ((await prisma.webhook.count({ where: scoped(ctx) })) >= MAX_WEBHOOKS) {
    throw new ValidationError(`You can have up to ${MAX_WEBHOOKS} webhooks.`);
  }
  const secret = newWebhookSecret();
  const webhook = await prisma.webhook.create({
    data: { organizationId: ctx.organizationId, url: input.url, events: [...new Set(input.events)], secret: encryptSecret(secret) },
  });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'webhook.created',
    targetType: 'Webhook',
    targetId: webhook.id,
    metadata: { url: webhook.url, events: webhook.events },
  });
  return { webhook, secret };
}

export async function updateWebhook(ctx: TenantContext, webhookId: string, raw: unknown): Promise<Webhook> {
  requireRole(ctx, 'ADMIN');
  await requireFeature(ctx.organizationId, 'webhooks');
  const existing = found(await prisma.webhook.findFirst({ where: scoped(ctx, { id: webhookId }) }), 'Webhook not found');
  const input = WebhookInputSchema.parse(raw);
  if (input.url !== existing.url) await assertSafeTarget(input.url);
  const webhook = await prisma.webhook.update({ where: { id: existing.id }, data: { url: input.url, events: [...new Set(input.events)] } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'webhook.updated',
    targetType: 'Webhook',
    targetId: webhook.id,
    metadata: { url: webhook.url, events: webhook.events },
  });
  return webhook;
}

export async function setWebhookEnabled(ctx: TenantContext, webhookId: string, enabled: boolean): Promise<void> {
  requireRole(ctx, 'ADMIN');
  if (enabled) await requireFeature(ctx.organizationId, 'webhooks');
  const webhook = found(await prisma.webhook.findFirst({ where: scoped(ctx, { id: webhookId }) }), 'Webhook not found');
  await prisma.webhook.update({ where: { id: webhook.id }, data: { enabled } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: enabled ? 'webhook.enabled' : 'webhook.disabled',
    targetType: 'Webhook',
    targetId: webhook.id,
  });
}

export async function rotateWebhookSecret(ctx: TenantContext, webhookId: string): Promise<string> {
  requireRole(ctx, 'ADMIN');
  requireEncryption();
  const webhook = found(await prisma.webhook.findFirst({ where: scoped(ctx, { id: webhookId }) }), 'Webhook not found');
  const secret = newWebhookSecret();
  await prisma.webhook.update({ where: { id: webhook.id }, data: { secret: encryptSecret(secret) } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'webhook.secret_rotated',
    targetType: 'Webhook',
    targetId: webhook.id,
  });
  return secret;
}

export async function deleteWebhook(ctx: TenantContext, webhookId: string): Promise<void> {
  requireRole(ctx, 'ADMIN');
  const webhook = found(await prisma.webhook.findFirst({ where: scoped(ctx, { id: webhookId }) }), 'Webhook not found');
  await prisma.webhook.delete({ where: { id: webhook.id } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'webhook.deleted',
    targetType: 'Webhook',
    targetId: webhook.id,
    metadata: { url: webhook.url },
  });
}

/** Queues a signed test event for the worker to deliver (one attempt). */
export async function queueTestWebhook(ctx: TenantContext, webhookId: string): Promise<WebhookDelivery> {
  requireRole(ctx, 'ADMIN');
  await requireFeature(ctx.organizationId, 'webhooks');
  const webhook = found(await prisma.webhook.findFirst({ where: scoped(ctx, { id: webhookId }) }), 'Webhook not found');
  if (!webhook.enabled) throw new ValidationError('Turn the webhook on before sending a test event.');
  const delivery = await prisma.webhookDelivery.create({
    data: {
      organizationId: ctx.organizationId,
      webhookId: webhook.id,
      event: WEBHOOK_TEST_EVENT,
      payload: jsonValue({
        event: WEBHOOK_TEST_EVENT,
        createdAt: new Date().toISOString(),
        data: { message: 'This is a test event from FrictionLens. Verify the X-FrictionLens-Signature header with your signing secret.' },
      }),
    },
  });
  const queue = await getQueue('webhooks');
  await queue.add('deliver', { deliveryId: delivery.id }, { jobId: `delivery-${delivery.id}`, attempts: 1 });
  return delivery;
}

// ---------------------------------------------------------------------------
// Slack
// ---------------------------------------------------------------------------

export interface SlackSettingsInput {
  webhookUrl?: string | null;
  channelName: string;
  minSeverity: string;
}

/**
 * Connects Slack or updates its settings. On update, an empty webhook URL keeps the saved one.
 * The URL is stored encrypted.
 */
export async function saveSlackIntegration(ctx: TenantContext, raw: SlackSettingsInput): Promise<SlackIntegration> {
  requireRole(ctx, 'ADMIN');
  await requireFeature(ctx.organizationId, 'slack');
  requireEncryption();
  const existing = await prisma.slackIntegration.findUnique({ where: { organizationId: ctx.organizationId } });
  const cleaned = { ...raw, channelName: raw.channelName.trim().replace(/^#/, '') };
  const keepUrl = !!existing && !raw.webhookUrl?.trim();
  let data: { channelName: string; minSeverity: SlackIntegration['minSeverity']; webhookUrl?: string };
  if (keepUrl) {
    const input = SlackInputSchema.omit({ webhookUrl: true }).parse(cleaned);
    data = { channelName: input.channelName, minSeverity: input.minSeverity };
  } else {
    const input = SlackInputSchema.parse(cleaned);
    data = { channelName: input.channelName, minSeverity: input.minSeverity, webhookUrl: encryptSecret(input.webhookUrl) };
  }
  const integration = existing
    ? await prisma.slackIntegration.update({ where: { id: existing.id }, data })
    : await prisma.slackIntegration.create({
        data: { organizationId: ctx.organizationId, channelName: data.channelName, minSeverity: data.minSeverity, webhookUrl: data.webhookUrl ?? '' },
      });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: existing ? 'slack.updated' : 'slack.connected',
    targetType: 'SlackIntegration',
    targetId: integration.id,
    metadata: { channelName: integration.channelName, minSeverity: integration.minSeverity, newUrl: !keepUrl },
  });
  return integration;
}

export async function disconnectSlack(ctx: TenantContext): Promise<void> {
  requireRole(ctx, 'ADMIN');
  const existing = await prisma.slackIntegration.findUnique({ where: { organizationId: ctx.organizationId } });
  if (!existing) return;
  await prisma.slackIntegration.delete({ where: { id: existing.id } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'slack.disconnected',
    targetType: 'SlackIntegration',
    targetId: existing.id,
  });
}

/** Posts a short test message to the connected channel. */
export async function sendSlackTest(ctx: TenantContext): Promise<string> {
  requireRole(ctx, 'ADMIN');
  const org = await requireFeature(ctx.organizationId, 'slack');
  const integration = found(await prisma.slackIntegration.findUnique({ where: { organizationId: ctx.organizationId } }), 'Slack is not connected');
  let url: string;
  try {
    url = decryptSecret(integration.webhookUrl);
  } catch {
    throw new ValidationError('The saved Slack URL cannot be read (was ENCRYPTION_KEY changed?). Paste the webhook URL again.');
  }
  try {
    await postSlackMessage(url, `FrictionLens is connected for ${org.name}`, [
      `Alerts for new or returning problems rated ${integration.minSeverity.toLowerCase()} or worse will appear in #${integration.channelName}.`,
    ]);
  } catch (err) {
    throw new ValidationError(`Slack did not accept the test message: ${(err as Error).message}`);
  }
  return integration.channelName;
}
