// Sites and ownership verification (Phase 1, section 7).
import { getPlanLimits, JOURNEY_TEMPLATES, type CreateSiteInput, type SiteType } from '@fl/shared';
import {
  acceptedVerificationTokens,
  assertSafeTarget,
  checkSiteVerification,
  demoMode,
  isDemoShopUrl,
  randomToken,
  UnsafeTargetError,
  type VerificationDeps,
  type VerificationResult,
} from '@fl/shared/server';
import type { Journey, Prisma, Site } from '../generated/prisma/client';
import { prisma } from '../index';
import { LimitError, NotFoundError, ValidationError } from '../tenant';
import { audit, type Db } from './common';

export interface SiteCtx {
  organizationId: string;
  userId?: string | null;
}

/** Origin plus an optional base path, without a trailing slash. */
export function normalizeBaseUrl(raw: string): string {
  const u = new URL(raw);
  const path = u.pathname.replace(/\/+$/, '');
  return `${u.protocol}//${u.host.toLowerCase()}${path}`;
}

export async function createSite(ctx: SiteCtx, input: CreateSiteInput, db: Db = prisma): Promise<Site> {
  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
  const limits = getPlanLimits(org.plan);
  const count = await db.site.count({ where: { organizationId: ctx.organizationId } });
  if (count >= limits.sites) {
    throw new LimitError(
      `The ${limits.name} plan includes ${limits.sites} site${limits.sites === 1 ? '' : 's'}. Upgrade to add more.`,
      org.plan === 'FREE' || org.plan === 'STARTER' ? 'GROWTH' : 'AGENCY',
    );
  }
  let baseUrl: string;
  try {
    baseUrl = normalizeBaseUrl((await assertSafeTarget(input.baseUrl)).toString());
  } catch (err) {
    if (err instanceof UnsafeTargetError) throw new ValidationError(err.message);
    throw err;
  }
  if (demoMode() && !isDemoShopUrl(baseUrl)) {
    throw new ValidationError('The live demo tests the bundled demo shop only. Run FrictionLens yourself to test your own site.');
  }
  const site = await db.site.create({
    data: {
      organizationId: ctx.organizationId,
      name: input.name,
      baseUrl,
      siteType: input.siteType,
      environment: input.environment,
      verificationToken: randomToken(18),
    },
  });
  await audit(db, { organizationId: ctx.organizationId, userId: ctx.userId, action: 'site.created', targetType: 'Site', targetId: site.id, metadata: { baseUrl } });
  return site;
}

export interface VerifyOutcome {
  site: Site;
  result: VerificationResult;
}

/** Checks DNS, the meta tag and the well-known file, and records the outcome on the site. */
export async function verifySite(ctx: SiteCtx | null, siteId: string, deps: VerificationDeps = {}): Promise<VerifyOutcome> {
  const site = await prisma.site.findFirst({ where: { id: siteId, ...(ctx ? { organizationId: ctx.organizationId } : {}) } });
  if (!site) throw new NotFoundError('Site not found');
  const result = await checkSiteVerification(
    { baseUrl: site.baseUrl, tokens: acceptedVerificationTokens(site), wildcard: site.verifiedWildcard },
    deps,
  );
  const now = new Date();
  const updated = await prisma.site.update({
    where: { id: site.id },
    data: result.ok
      ? { verifiedAt: now, verificationMethod: result.method, lastVerificationCheckAt: now, verificationError: null }
      : // A failed re-check of a verified site un-verifies it: tests stop until it passes again.
        { verifiedAt: null, lastVerificationCheckAt: now, verificationError: result.details.join('\n').slice(0, 2000) },
  });
  if (result.ok !== !!site.verifiedAt) {
    await audit(prisma, {
      organizationId: site.organizationId,
      userId: ctx?.userId,
      action: result.ok ? 'site.verified' : 'site.unverified',
      targetType: 'Site',
      targetId: site.id,
      metadata: result.ok ? { method: result.method ?? null } : { details: result.details },
    });
  }
  return { site: updated, result };
}

/** Creates the site journeys for the given template keys (skipping ones the site already has). */
export async function addTemplateJourneys(ctx: SiteCtx, siteId: string, keys: string[], db: Db = prisma): Promise<Journey[]> {
  const existing = await db.journey.findMany({ where: { organizationId: ctx.organizationId, siteId, archivedAt: null } });
  const out: Journey[] = [];
  for (const key of keys) {
    const t = JOURNEY_TEMPLATES.find((x) => x.key === key);
    if (!t || t.key === 'custom' || t.variables.length) continue;
    const found = existing.find((j) => j.templateKey === key);
    if (found) {
      out.push(found);
      continue;
    }
    out.push(
      await db.journey.create({
        data: {
          organizationId: ctx.organizationId,
          siteId,
          templateKey: t.key,
          name: t.name,
          goal: t.goal,
          startPath: t.startPath,
          successCriteria: t.successCriteria as unknown as Prisma.InputJsonValue,
          stopBeforePayment: t.stopBeforePayment,
          maxSteps: t.maxSteps,
        },
      }),
    );
  }
  return out;
}

export function defaultJourneyKeys(siteType: SiteType): string[] {
  switch (siteType) {
    case 'SAAS':
      return ['sign-up', 'log-in'];
    case 'OTHER':
      return ['sign-up', 'contact-support'];
    default:
      return ['sign-up', 'reach-checkout'];
  }
}
