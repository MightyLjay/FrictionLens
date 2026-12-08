// Organization settings: name and alert threshold, Agency white-label branding, the allowlist
// token, and saved test credentials for sites.
import { CredentialInputSchema, OrganizationInputSchema } from '@fl/shared';
import { encryptSecret, randomToken, storage, storageKeys } from '@fl/shared/server';
import type { Organization, SiteCredential } from '../generated/prisma/client';
import { prisma } from '../index';
import { found, requireRole, scoped, ValidationError, type TenantContext } from '../tenant';
import { audit } from './common';
import { requireEncryption, requireFeature } from './integrations';

export const MAX_LOGO_BYTES = 512 * 1024;
export const MAX_CREDENTIALS_PER_SITE = 10;
export const LOGO_EXTENSIONS = ['png', 'jpg', 'webp'] as const;
export type LogoExtension = (typeof LOGO_EXTENSIONS)[number];

export async function updateOrganization(ctx: TenantContext, raw: unknown): Promise<Organization> {
  requireRole(ctx, 'ADMIN');
  const input = OrganizationInputSchema.parse(raw);
  const org = await prisma.organization.update({
    where: { id: ctx.organizationId },
    data: { name: input.name, alertMinSeverity: input.alertMinSeverity },
  });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'organization.updated',
    targetType: 'Organization',
    targetId: org.id,
    metadata: { name: org.name, alertMinSeverity: org.alertMinSeverity },
  });
  return org;
}

/** Identifies PNG, JPEG and WebP by their first bytes. SVG is not accepted (it can carry scripts). */
export function detectLogoType(bytes: Uint8Array): LogoExtension | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) return 'webp';
  return null;
}

export const LOGO_CONTENT_TYPES: Record<LogoExtension, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export function brandingLogoPath(organizationId: string, ext: LogoExtension, version: string): string {
  return `/api/branding/${organizationId}/logo.${ext}?v=${version}`;
}

export interface WhiteLabelInput {
  name: string;
  /** New logo bytes, if one was uploaded. */
  logo?: Uint8Array | null;
  removeLogo?: boolean;
}

/** Agency only: the name and logo that replace FrictionLens branding on reports. */
export async function saveWhiteLabel(ctx: TenantContext, input: WhiteLabelInput): Promise<Organization> {
  requireRole(ctx, 'ADMIN');
  await requireFeature(ctx.organizationId, 'whiteLabel');
  const name = input.name.trim().slice(0, 80) || null;
  let logoUrl: string | null | undefined;

  if (input.logo && input.logo.byteLength > 0) {
    if (input.logo.byteLength > MAX_LOGO_BYTES) throw new ValidationError('The logo must be 512 KB or smaller.');
    const ext = detectLogoType(input.logo);
    if (!ext) throw new ValidationError('Upload a PNG, JPEG or WebP image.');
    for (const other of LOGO_EXTENSIONS) {
      if (other !== ext) await storage().delete(storageKeys.logo(ctx.organizationId, other));
    }
    await storage().put(storageKeys.logo(ctx.organizationId, ext), Buffer.from(input.logo), LOGO_CONTENT_TYPES[ext]);
    logoUrl = brandingLogoPath(ctx.organizationId, ext, Date.now().toString(36));
  } else if (input.removeLogo) {
    for (const ext of LOGO_EXTENSIONS) await storage().delete(storageKeys.logo(ctx.organizationId, ext));
    logoUrl = null;
  }

  const org = await prisma.organization.update({
    where: { id: ctx.organizationId },
    data: { whiteLabelName: name, ...(logoUrl !== undefined ? { whiteLabelLogoUrl: logoUrl } : {}) },
  });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'organization.white_label_updated',
    targetType: 'Organization',
    targetId: org.id,
    metadata: { name, logo: logoUrl === undefined ? 'unchanged' : logoUrl ? 'uploaded' : 'removed' },
  });
  return org;
}

/** Replaces the X-FrictionLens-Token value. Owners must update their bot-protection allowlist after this. */
export async function regenerateAllowlistToken(ctx: TenantContext): Promise<string> {
  requireRole(ctx, 'ADMIN');
  const token = `flt_${randomToken(24)}`;
  await prisma.organization.update({ where: { id: ctx.organizationId }, data: { allowlistToken: token } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'organization.allowlist_token_regenerated',
    targetType: 'Organization',
    targetId: ctx.organizationId,
  });
  return token;
}

// ---------------------------------------------------------------------------
// Test credentials
// ---------------------------------------------------------------------------

export interface CredentialFormInput {
  siteId: string;
  label: string;
  kind: string;
  username: string;
  /** Empty on update keeps the saved secret. */
  password: string;
  notes?: string | null;
}

/** Creates or updates a saved login or test card. Secrets are encrypted with ENCRYPTION_KEY. */
export async function saveCredential(ctx: TenantContext, raw: CredentialFormInput, credentialId?: string | null): Promise<SiteCredential> {
  requireRole(ctx, 'ADMIN');
  requireEncryption();
  const existing = credentialId
    ? found(await prisma.siteCredential.findFirst({ where: scoped(ctx, { id: credentialId }) }), 'Credential not found')
    : null;
  const keepSecret = !!existing && !raw.password;
  const parsed = keepSecret
    ? { ...CredentialInputSchema.omit({ password: true }).parse(raw), password: null }
    : CredentialInputSchema.parse(raw);
  found(await prisma.site.findFirst({ where: scoped(ctx, { id: parsed.siteId }), select: { id: true } }), 'Site not found');
  if (parsed.kind === 'TEST_CARD' && !/^[0-9 ]{12,23}$/.test(parsed.username)) {
    throw new ValidationError('Enter the test card number using digits only.');
  }
  if (!existing) {
    const count = await prisma.siteCredential.count({ where: scoped(ctx, { siteId: parsed.siteId }) });
    if (count >= MAX_CREDENTIALS_PER_SITE) throw new ValidationError(`A site can have up to ${MAX_CREDENTIALS_PER_SITE} saved credentials.`);
  }
  const data = {
    siteId: parsed.siteId,
    label: parsed.label,
    kind: parsed.kind,
    username: parsed.username,
    notes: parsed.notes || null,
    ...(parsed.password ? { encryptedPassword: encryptSecret(parsed.password) } : {}),
  };
  const credential = existing
    ? await prisma.siteCredential.update({ where: { id: existing.id }, data })
    : await prisma.siteCredential.create({
        data: { ...data, organizationId: ctx.organizationId, encryptedPassword: encryptSecret(parsed.password ?? '') },
      });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: existing ? 'credential.updated' : 'credential.created',
    targetType: 'SiteCredential',
    targetId: credential.id,
    metadata: { label: credential.label, kind: credential.kind, siteId: credential.siteId, secretChanged: !keepSecret },
  });
  return credential;
}

export async function deleteCredential(ctx: TenantContext, credentialId: string): Promise<void> {
  requireRole(ctx, 'ADMIN');
  const credential = found(await prisma.siteCredential.findFirst({ where: scoped(ctx, { id: credentialId }) }), 'Credential not found');
  await prisma.siteCredential.delete({ where: { id: credential.id } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'credential.deleted',
    targetType: 'SiteCredential',
    targetId: credential.id,
    metadata: { label: credential.label, kind: credential.kind, siteId: credential.siteId },
  });
}

/** Shows enough of a saved username to recognise it. Card numbers show the last 4 digits only. */
export function maskCredentialUsername(kind: SiteCredential['kind'], username: string): string {
  if (kind === 'TEST_CARD') return `•••• ${username.replace(/\s+/g, '').slice(-4)}`;
  return username;
}
