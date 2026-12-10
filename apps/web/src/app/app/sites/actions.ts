'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma, requireRole, scoped } from '@fl/db';
import { addTemplateJourneys, audit, createBatch, createSite, defaultJourneyKeys, schedulerId, verifySite } from '@fl/db/services';
import { CreateSiteInputSchema, SiteSettingsInputSchema } from '@fl/shared';
import { createLogger, getQueue, hostMatchesPattern, isPublicSuffix, storage, storageKeys } from '@fl/shared/server';
import { limitExceeded, TOO_MANY } from '@/lib/rate-limit';
import { actionError, formList, formString, type ActionState } from '@/lib/actions';
import { requireTenant } from '@/lib/session';

const log = createLogger('web.sites');

export async function createSiteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  const limited = await limitExceeded([{ key: `site-create:${ctx.organizationId}`, limit: 20, windowSeconds: 3600 }], TOO_MANY);
  if (limited) return { error: limited };
  let siteId: string;
  try {
    const input = CreateSiteInputSchema.parse({
      name: formString(formData, 'name'),
      baseUrl: formString(formData, 'baseUrl'),
      siteType: formString(formData, 'siteType') || undefined,
      environment: formString(formData, 'environment') || undefined,
    });
    const site = await createSite(ctx, input);
    await addTemplateJourneys(ctx, site.id, defaultJourneyKeys(site.siteType));
    siteId = site.id;
  } catch (err) {
    return actionError(err);
  }
  redirect(`/app/sites/${siteId}/verify`);
}

export async function checkVerificationAction(siteId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  const limited = await limitExceeded([{ key: `verify:${ctx.organizationId}`, limit: 20, windowSeconds: 600 }], TOO_MANY);
  if (limited) return { error: limited };
  try {
    const { result } = await verifySite(ctx, siteId);
    revalidatePath(`/app/sites/${siteId}`, 'layout');
    if (result.ok) return { ok: true, message: 'Ownership verified. You can run tests now.' };
    return { ok: false, error: 'We could not find your verification token yet.', data: { details: result.details } };
  } catch (err) {
    return actionError(err);
  }
}

export async function runTestsNowAction(siteId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  let batchId: string;
  try {
    const journeyIds = formList(formData, 'journeyIds');
    const personaIds = formList(formData, 'personaIds');
    if (!journeyIds.length) return { error: 'Pick at least one journey.' };
    if (!personaIds.length) return { error: 'Pick at least one persona.' };
    const { batch } = await createBatch({
      organizationId: ctx.organizationId,
      siteId,
      triggeredBy: formString(formData, 'trigger') === 'ONBOARDING' ? 'ONBOARDING' : 'MANUAL',
      journeyIds,
      personaIds,
      userId: ctx.userId,
    });
    batchId = batch.id;
  } catch (err) {
    return actionError(err);
  }
  const next = formString(formData, 'next');
  redirect(next === 'onboarding' ? `/onboarding?step=4&siteId=${siteId}&batchId=${batchId}` : `/app/sites/${siteId}/runs?batch=${batchId}`);
}

export async function updateSiteSettingsAction(siteId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant('ADMIN');
  try {
    const site = await prisma.site.findFirst({ where: scoped(ctx, { id: siteId }) });
    if (!site) return { error: 'Site not found.' };
    const input = SiteSettingsInputSchema.parse({
      name: formString(formData, 'name'),
      environment: formString(formData, 'environment'),
      siteType: formString(formData, 'siteType'),
      monthlyVisitors: formString(formData, 'monthlyVisitors'),
      conversionRate: formString(formData, 'conversionRate'),
      averageOrderValue: formString(formData, 'averageOrderValue'),
      currency: formString(formData, 'currency') || 'USD',
      country: formString(formData, 'country') || 'US',
      allowedDomains: formString(formData, 'allowedDomains')
        .split(/[\s,]+/)
        .map((d) => d.trim())
        .filter(Boolean),
      verifiedWildcard: formString(formData, 'verifiedWildcard').trim() || null,
    });
    const shared = input.allowedDomains.filter((d) => isPublicSuffix(d));
    if (shared.length) {
      return {
        error: `${shared.join(', ')} ${shared.length === 1 ? 'is' : 'are'} shared by many unrelated sites (a public suffix), so personas can't be allowed onto all of it.`,
        fieldErrors: { allowedDomains: ['Use the exact domain, such as checkout.stripe.com.'] },
      };
    }
    if (input.verifiedWildcard && isPublicSuffix(input.verifiedWildcard)) {
      return { error: `${input.verifiedWildcard} covers many unrelated sites (a public suffix), so it can't be verified.`, fieldErrors: { verifiedWildcard: ['Use a pattern under a domain you own, such as *.preview.example.com.'] } };
    }
    if (input.verifiedWildcard && !hostMatchesPattern(new URL(site.baseUrl).hostname, input.verifiedWildcard)) {
      return { error: `The wildcard must cover the site's own address (${new URL(site.baseUrl).hostname}).`, fieldErrors: { verifiedWildcard: ['Use a pattern that includes the site address.'] } };
    }
    const wildcardChanged = (input.verifiedWildcard ?? null) !== (site.verifiedWildcard ?? null);
    await prisma.site.update({
      where: { id: site.id },
      data: {
        ...input,
        verifiedWildcard: input.verifiedWildcard ?? null,
        // A new wildcard must be proven with a DNS TXT record on the parent domain before tests run again.
        ...(wildcardChanged && input.verifiedWildcard ? { verifiedAt: null, verificationError: 'Check ownership again to cover the new wildcard.' } : {}),
      },
    });
    await audit(prisma, {
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      action: 'site.updated',
      targetType: 'Site',
      targetId: site.id,
      metadata: { fields: Object.keys(input) },
    });
    revalidatePath(`/app/sites/${siteId}`, 'layout');
    return { ok: true, message: wildcardChanged && input.verifiedWildcard ? 'Saved. Check ownership again to cover the new wildcard.' : 'Saved.' };
  } catch (err) {
    return actionError(err);
  }
}

export async function deleteSiteAction(siteId: string): Promise<void> {
  const { ctx } = await requireTenant();
  requireRole(ctx, 'ADMIN');
  const site = await prisma.site.findFirst({ where: scoped(ctx, { id: siteId }), include: { schedules: true } });
  if (!site) redirect('/app');
  const runs = await prisma.run.findMany({ where: { siteId: site.id }, select: { id: true } });
  for (const run of runs) {
    await storage()
      .deletePrefix(storageKeys.runPrefix(ctx.organizationId, run.id))
      .catch((err) => log.warn({ err, runId: run.id }, 'could not delete run media'));
  }
  if (site.schedules.length) {
    try {
      const queue = await getQueue('schedules');
      for (const s of site.schedules) await queue.removeJobScheduler(schedulerId(s.id));
    } catch (err) {
      log.warn({ err }, 'could not remove schedule timers');
    }
  }
  await prisma.site.delete({ where: { id: site.id } });
  await audit(prisma, { organizationId: ctx.organizationId, userId: ctx.userId, action: 'site.deleted', targetType: 'Site', targetId: site.id, metadata: { baseUrl: site.baseUrl } });
  redirect('/app');
}

export async function addJourneyTemplatesAction(siteId: string, formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  const site = await prisma.site.findFirst({ where: scoped(ctx, { id: siteId }), select: { id: true } });
  if (!site) return;
  const keys = formList(formData, 'templateKeys');
  await addTemplateJourneys(ctx, site.id, keys);
  revalidatePath(`/app/sites/${siteId}`, 'layout');
}
