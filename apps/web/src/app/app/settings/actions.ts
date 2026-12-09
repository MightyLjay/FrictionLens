'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from '@fl/db';
import {
  changeMemberRole,
  createApiKey,
  createCheckoutSession,
  createPortalSession,
  createWebhook,
  deleteCredential,
  deleteWebhook,
  disconnectSlack,
  inviteMember,
  MAX_LOGO_BYTES,
  queueTestWebhook,
  regenerateAllowlistToken,
  removeMember,
  revokeApiKey,
  revokeInvitation,
  rotateWebhookSecret,
  saveCredential,
  saveSlackIntegration,
  saveWhiteLabel,
  sendSlackTest,
  setWebhookEnabled,
  updateOrganization,
  updateWebhook,
  workerStatus,
} from '@fl/db/services';
import { emailElements, sendEmail } from '@fl/emails';
import { appUrl } from '@fl/shared/server';
import { limitExceeded, TOO_MANY } from '@/lib/rate-limit';
import { actionError, formList, formString, type ActionState } from '@/lib/actions';
import { ORG_COOKIE, requireTenant } from '@/lib/session';

const SETTINGS = '/app/settings';

// ---------------------------------------------------------------------------
// Organization
// ---------------------------------------------------------------------------

export async function updateOrganizationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const org = await updateOrganization(ctx, { name: formString(formData, 'name'), alertMinSeverity: formString(formData, 'alertMinSeverity') });
    revalidatePath('/app', 'layout');
    return { ok: true, message: `Saved ${org.name}.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function saveWhiteLabelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const file = formData.get('logo');
    let logo: Uint8Array | null = null;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_LOGO_BYTES) return { error: 'The logo must be 512 KB or smaller.' };
      logo = new Uint8Array(await file.arrayBuffer());
    }
    await saveWhiteLabel(ctx, { name: formString(formData, 'whiteLabelName'), logo, removeLogo: formString(formData, 'removeLogo') === 'on' });
    revalidatePath(`${SETTINGS}/organization`);
    return { ok: true, message: 'Report branding saved. New and existing reports use it.' };
  } catch (err) {
    return actionError(err);
  }
}

export async function regenerateAllowlistAction(_prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    await regenerateAllowlistToken(ctx);
    revalidatePath(`${SETTINGS}/allowlist`);
    return { ok: true, message: 'New token created. Update the rule in your bot protection; the old token no longer identifies FrictionLens.' };
  } catch (err) {
    return actionError(err);
  }
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

async function sendInvitation(opts: { email: string; token: string; organizationName: string; inviterName: string }) {
  const url = appUrl(`/invite/${opts.token}`);
  const delivery = await sendEmail({
    to: opts.email,
    subject: `${opts.inviterName} invited you to ${opts.organizationName} on FrictionLens`,
    react: emailElements.invite({ organizationName: opts.organizationName, inviterName: opts.inviterName, url }),
  });
  return { url, delivered: delivery.delivered };
}

function deliveryNote(delivered: 'resend' | 'dev-mailbox' | 'skipped'): string {
  if (delivered === 'resend') return 'We emailed them a link.';
  if (delivered === 'dev-mailbox') return 'Email is not configured, so the message is in the development mailbox (/dev/mailbox).';
  return 'Email is not configured (RESEND_API_KEY), so send them the link below yourself.';
}

export async function inviteMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, user, org } = await requireTenant();
  const limited = await limitExceeded([{ key: `invite:org:${ctx.organizationId}`, limit: 30, windowSeconds: 3600 }, { key: `invite:user:${user.id}`, limit: 20, windowSeconds: 3600 }], TOO_MANY);
  if (limited) return { error: limited };
  try {
    const { invitation, token } = await inviteMember(ctx, { email: formString(formData, 'email'), role: formString(formData, 'role') || 'MEMBER' });
    const { url, delivered } = await sendInvitation({
      email: invitation.email,
      token,
      organizationName: org.name,
      inviterName: user.name || user.email || 'A teammate',
    });
    revalidatePath(`${SETTINGS}/members`);
    return {
      ok: true,
      message: `Invited ${invitation.email}. ${deliveryNote(delivered)}`,
      data: { secret: url, secretLabel: 'Invitation link', secretNote: 'It works once, for that email address, for 7 days.' },
    };
  } catch (err) {
    return actionError(err);
  }
}

export async function resendInvitationAction(invitationId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx, user, org } = await requireTenant();
  const limited = await limitExceeded([{ key: `invite:org:${ctx.organizationId}`, limit: 30, windowSeconds: 3600 }, { key: `invite:user:${user.id}`, limit: 20, windowSeconds: 3600 }], TOO_MANY);
  if (limited) return { error: limited };
  try {
    const existing = await prisma.invitation.findFirst({ where: { id: invitationId, organizationId: ctx.organizationId } });
    if (!existing) return { error: 'That invitation no longer exists.' };
    const { invitation, token } = await inviteMember(ctx, { email: existing.email, role: existing.role });
    const { url, delivered } = await sendInvitation({ email: invitation.email, token, organizationName: org.name, inviterName: user.name || user.email || 'A teammate' });
    revalidatePath(`${SETTINGS}/members`);
    return {
      ok: true,
      message: `Sent a new link to ${invitation.email}; the old one no longer works. ${deliveryNote(delivered)}`,
      data: { secret: url, secretLabel: 'Invitation link', secretNote: 'It works once, for that email address, for 7 days.' },
    };
  } catch (err) {
    return actionError(err);
  }
}

export async function revokeInvitationAction(invitationId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await revokeInvitation(ctx, invitationId);
  revalidatePath(`${SETTINGS}/members`);
}

export async function changeRoleAction(membershipId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const m = await changeMemberRole(ctx, { membershipId, role: formString(formData, 'role') });
    revalidatePath(`${SETTINGS}/members`);
    return { ok: true, message: `Role changed to ${m.role.toLowerCase()}.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function removeMemberAction(membershipId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const { leftSelf } = await removeMember(ctx, membershipId);
    if (leftSelf) {
      (await cookies()).delete(ORG_COOKIE);
      redirect('/app');
    }
    revalidatePath(`${SETTINGS}/members`);
    return { ok: true, message: 'Member removed.' };
  } catch (err) {
    return actionError(err);
  }
}

// ---------------------------------------------------------------------------
// Billing
// ---------------------------------------------------------------------------

export async function checkoutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, user } = await requireTenant();
  let url: string;
  try {
    url = await createCheckoutSession(ctx, { plan: formString(formData, 'plan'), interval: formString(formData, 'interval') }, { email: user.email });
  } catch (err) {
    return actionError(err);
  }
  redirect(url);
}

export async function portalAction(_prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  let url: string;
  try {
    url = await createPortalSession(ctx);
  } catch (err) {
    return actionError(err);
  }
  redirect(url);
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------

export async function createApiKeyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const { apiKey, key } = await createApiKey(ctx, { name: formString(formData, 'name') });
    revalidatePath(`${SETTINGS}/api-keys`);
    return { ok: true, message: `Created “${apiKey.name}”.`, data: { secret: key, secretLabel: 'API key', secretNote: 'Store it in your CI secrets. Only a hash is kept, so it cannot be shown again.' } };
  } catch (err) {
    return actionError(err);
  }
}

export async function revokeApiKeyAction(apiKeyId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await revokeApiKey(ctx, apiKeyId);
  revalidatePath(`${SETTINGS}/api-keys`);
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

export async function createWebhookAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const { webhook, secret } = await createWebhook(ctx, { url: formString(formData, 'url'), events: formList(formData, 'events') });
    revalidatePath(`${SETTINGS}/webhooks`);
    return {
      ok: true,
      message: `Webhook added for ${new URL(webhook.url).host}.`,
      data: { secret, secretLabel: 'Signing secret', secretNote: 'Use it to verify the X-FrictionLens-Signature header. It is stored encrypted and cannot be shown again; rotate it if you lose it.' },
    };
  } catch (err) {
    return actionError(err);
  }
}

export async function updateWebhookAction(webhookId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    await updateWebhook(ctx, webhookId, { url: formString(formData, 'url'), events: formList(formData, 'events') });
    revalidatePath(`${SETTINGS}/webhooks`);
    return { ok: true, message: 'Webhook saved.' };
  } catch (err) {
    return actionError(err);
  }
}

export async function toggleWebhookAction(webhookId: string, enabled: boolean, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    await setWebhookEnabled(ctx, webhookId, enabled);
    revalidatePath(`${SETTINGS}/webhooks`);
    return { ok: true, message: enabled ? 'Webhook turned on.' : 'Webhook turned off.' };
  } catch (err) {
    return actionError(err);
  }
}

export async function rotateWebhookSecretAction(webhookId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const secret = await rotateWebhookSecret(ctx, webhookId);
    revalidatePath(`${SETTINGS}/webhooks`);
    return { ok: true, message: 'New signing secret created. Deliveries are signed with it from now on.', data: { secret, secretLabel: 'Signing secret' } };
  } catch (err) {
    return actionError(err);
  }
}

export async function testWebhookAction(webhookId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  const limited = await limitExceeded([{ key: `webhook-test:${ctx.organizationId}`, limit: 10, windowSeconds: 600 }], TOO_MANY);
  if (limited) return { error: limited };
  try {
    await queueTestWebhook(ctx, webhookId);
    const worker = await workerStatus();
    revalidatePath(`${SETTINGS}/webhooks`);
    return {
      ok: true,
      message: worker.online
        ? 'Test event queued. Its result appears under Recent deliveries in a few seconds (refresh the page).'
        : 'Test event queued, but no worker is online to deliver it. It will be sent when a worker starts.',
    };
  } catch (err) {
    return actionError(err);
  }
}

export async function deleteWebhookAction(webhookId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await deleteWebhook(ctx, webhookId);
  revalidatePath(`${SETTINGS}/webhooks`);
}

// ---------------------------------------------------------------------------
// Slack
// ---------------------------------------------------------------------------

export async function saveSlackAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const slack = await saveSlackIntegration(ctx, {
      webhookUrl: formString(formData, 'webhookUrl'),
      channelName: formString(formData, 'channelName'),
      minSeverity: formString(formData, 'minSeverity'),
    });
    revalidatePath(`${SETTINGS}/slack`);
    return { ok: true, message: `Slack alerts go to #${slack.channelName}. Send a test message to check the connection.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function testSlackAction(_prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  const limited = await limitExceeded([{ key: `slack-test:${ctx.organizationId}`, limit: 10, windowSeconds: 600 }], TOO_MANY);
  if (limited) return { error: limited };
  try {
    const channel = await sendSlackTest(ctx);
    return { ok: true, message: `Test message sent to #${channel}.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function disconnectSlackAction(_formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await disconnectSlack(ctx);
  revalidatePath(`${SETTINGS}/slack`);
}

// ---------------------------------------------------------------------------
// Test credentials
// ---------------------------------------------------------------------------

export async function saveCredentialAction(credentialId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const credential = await saveCredential(
      ctx,
      {
        siteId: formString(formData, 'siteId'),
        label: formString(formData, 'label'),
        kind: formString(formData, 'kind') || 'ACCOUNT',
        username: formString(formData, 'username'),
        password: formString(formData, 'password'),
        notes: formString(formData, 'notes') || null,
      },
      credentialId,
    );
    revalidatePath(`${SETTINGS}/credentials`);
    revalidatePath(`/app/sites/${credential.siteId}`, 'layout');
    return { ok: true, message: credentialId ? `Saved “${credential.label}”.` : `Added “${credential.label}”. Testers use it on their next run.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function deleteCredentialAction(credentialId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await deleteCredential(ctx, credentialId);
  revalidatePath(`${SETTINGS}/credentials`);
}
