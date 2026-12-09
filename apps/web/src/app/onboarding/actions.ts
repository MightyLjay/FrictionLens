'use server';

// Server actions for the 4-step onboarding wizard at /onboarding. A brand-new account has no
// organization yet, so the first action that needs one creates it here (and sets the org
// cookie, which Next.js only allows in a server action or route handler, not while rendering).
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma, scoped, type TenantContext, type User } from '@fl/db';
import { addTemplateJourneys, createOrganization, createSite, defaultJourneyKeys, normalizeBaseUrl, verifySite } from '@fl/db/services';
import { CreateSiteInputSchema, type CreateSiteInput } from '@fl/shared';
import { env } from '@fl/shared/server';
import { limitExceeded, TOO_MANY } from '@/lib/rate-limit';
import { actionError, formString, type ActionState } from '@/lib/actions';
import { ORG_COOKIE, getTenant, requireTenant, requireUser } from '@/lib/session';

// Webmail domains say nothing about the company, so they never become the team name.
const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'gmx.de',
  'web.de',
  'mail.com',
  'yandex.com',
  'zoho.com',
]);

/** A first name for the new organization; it can be renamed in Settings → Organization. */
function defaultOrganizationName(user: Pick<User, 'name' | 'email'>): string {
  const first = user.name?.trim().split(/\s+/)[0];
  if (first) return `${first}'s team`;
  const domain = user.email?.split('@')[1]?.toLowerCase();
  if (domain && !PERSONAL_EMAIL_DOMAINS.has(domain)) {
    // acme-widgets.com → "Acme Widgets"
    const label = (domain.split('.')[0] ?? '')
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    if (label) return label;
  }
  return 'My team';
}

/** The user's current organization, created on the spot for a brand-new account. */
async function onboardingTenant(): Promise<TenantContext> {
  const user = await requireUser('/onboarding');
  const tenant = await getTenant();
  if (tenant) return tenant.ctx;
  const org = await createOrganization({ name: defaultOrganizationName(user), ownerUserId: user.id });
  (await cookies()).set(ORG_COOKIE, org.id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 365 * 24 * 3600 });
  return { organizationId: org.id, userId: user.id, role: 'OWNER' };
}

function stepUrl(step: 2 | 3, siteId: string): string {
  return `/onboarding?step=${step}&siteId=${encodeURIComponent(siteId)}`;
}

async function addSite(ctx: TenantContext, input: CreateSiteInput): Promise<string> {
  const site = await createSite(ctx, input);
  await addTemplateJourneys(ctx, site.id, defaultJourneyKeys(site.siteType));
  return site.id;
}

/** Step 1: add the site from the form, then go on to verification. */
export async function createOnboardingSiteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let siteId: string;
  try {
    const input = CreateSiteInputSchema.parse({
      name: formString(formData, 'name'),
      baseUrl: formString(formData, 'baseUrl'),
      siteType: formString(formData, 'siteType') || undefined,
      environment: formString(formData, 'environment') || undefined,
    });
    siteId = await addSite(await onboardingTenant(), input);
  } catch (err) {
    return actionError(err);
  }
  redirect(stepUrl(2, siteId));
}

/** Step 1 shortcut: add the bundled demo shop (or reuse it if this organization already has it). */
export async function addDemoShopAction(_prev: ActionState, _formData: FormData): Promise<ActionState> {
  let target: string;
  try {
    const demoUrl = env().DEMO_SHOP_URL;
    if (!demoUrl) return { error: 'The demo shop is not configured on this server.' };
    const ctx = await onboardingTenant();
    const existing = await prisma.site.findFirst({ where: scoped(ctx, { baseUrl: normalizeBaseUrl(demoUrl) }) });
    if (existing) {
      target = stepUrl(existing.verifiedAt ? 3 : 2, existing.id);
    } else {
      const input = CreateSiteInputSchema.parse({
        name: 'Pinecrest Supply Co. (demo shop)',
        baseUrl: demoUrl,
        siteType: 'ECOMMERCE',
        environment: 'STAGING',
      });
      target = stepUrl(2, await addSite(ctx, input));
    }
  } catch (err) {
    return actionError(err);
  }
  redirect(target);
}

/** Step 2: check ownership; on success go straight on to picking tests. */
export async function checkOnboardingVerificationAction(siteId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  const limited = await limitExceeded([{ key: `verify:${ctx.organizationId}`, limit: 20, windowSeconds: 600 }], TOO_MANY);
  if (limited) return { error: limited };
  try {
    const { result } = await verifySite(ctx, siteId);
    if (!result.ok) return { ok: false, error: 'We could not find your verification token yet.', data: { details: result.details } };
  } catch (err) {
    return actionError(err);
  }
  redirect(stepUrl(3, siteId));
}

/** Step 4: mark the organization as onboarded and open the site's dashboard. */
export async function finishOnboardingAction(siteId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await prisma.organization.updateMany({ where: { id: ctx.organizationId, onboardedAt: null }, data: { onboardedAt: new Date() } });
  const site = await prisma.site.findFirst({ where: scoped(ctx, { id: siteId }), select: { id: true } });
  redirect(site ? `/app/sites/${site.id}` : '/app');
}
