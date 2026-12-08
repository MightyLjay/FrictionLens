// Site journeys: created from templates (with their {{variables}} filled in) or written by
// hand, edited, and archived (runs keep pointing at archived journeys).
import { JourneyInputSchema, interpolate, interpolateCriteria, journeyTemplate, placeholdersIn, type JourneyInput } from '@fl/shared';
import type { Journey, Prisma } from '../generated/prisma/client';
import { prisma } from '../index';
import { NotFoundError, ValidationError } from '../tenant';
import { audit } from './common';

type Ctx = { organizationId: string; userId?: string | null };

async function ownedSite(ctx: Ctx, siteId: string) {
  const site = await prisma.site.findFirst({ where: { id: siteId, organizationId: ctx.organizationId }, select: { id: true } });
  if (!site) throw new NotFoundError('Site not found');
  return site;
}

function assertNoPlaceholders(input: JourneyInput) {
  const left = [input.goal, ...input.successCriteria.map((c) => c.value)].flatMap(placeholdersIn);
  if (left.length) throw new ValidationError(`Fill in ${[...new Set(left)].map((p) => `{{${p}}}`).join(', ')} before saving.`);
}

/** Creates a journey, or updates it when `journeyId` is given. */
export async function saveJourney(ctx: Ctx, siteId: string, raw: unknown, journeyId?: string | null): Promise<Journey> {
  await ownedSite(ctx, siteId);
  const input = JourneyInputSchema.parse(raw);
  assertNoPlaceholders(input);
  const data = {
    name: input.name,
    goal: input.goal,
    startPath: input.startPath,
    successCriteria: input.successCriteria as unknown as Prisma.InputJsonValue,
    stopBeforePayment: input.stopBeforePayment,
    maxSteps: input.maxSteps,
  };
  let journey: Journey;
  if (journeyId) {
    const existing = await prisma.journey.findFirst({ where: { id: journeyId, organizationId: ctx.organizationId, siteId, archivedAt: null } });
    if (!existing) throw new NotFoundError('Journey not found');
    journey = await prisma.journey.update({ where: { id: existing.id }, data });
  } else {
    journey = await prisma.journey.create({
      data: { ...data, organizationId: ctx.organizationId, siteId, templateKey: input.templateKey ?? null },
    });
  }
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: journeyId ? 'journey.updated' : 'journey.created',
    targetType: 'Journey',
    targetId: journey.id,
    metadata: { name: journey.name },
  });
  return journey;
}

/** Creates a journey from a template, filling in its variables. */
export async function createJourneyFromTemplate(ctx: Ctx, siteId: string, key: string, vars: Record<string, string>): Promise<Journey> {
  const t = journeyTemplate(key);
  if (!t || t.key === 'custom') throw new ValidationError('Unknown journey template.');
  const missing = t.variables.filter((v) => !vars[v.name]?.trim());
  if (missing.length) throw new ValidationError(`Fill in ${missing.map((v) => v.label.toLowerCase()).join(' and ')}.`);
  const clean = Object.fromEntries(t.variables.map((v) => [v.name, vars[v.name]!.trim().slice(0, 100)]));
  // Values end up inside CSS selectors such as h1:has-text("…"); quotes would break them.
  if (Object.values(clean).some((v) => /["\\]/.test(v))) throw new ValidationError('Leave out quotes and backslashes.');
  return saveJourney(ctx, siteId, {
    name: t.variables.length ? `${t.name}: ${Object.values(clean).join(', ')}`.slice(0, 80) : t.name,
    goal: interpolate(t.goal, clean),
    startPath: t.startPath,
    successCriteria: interpolateCriteria(t.successCriteria, clean),
    stopBeforePayment: t.stopBeforePayment,
    maxSteps: t.maxSteps,
    templateKey: t.key,
  });
}

export async function archiveJourney(ctx: Ctx, siteId: string, journeyId: string): Promise<void> {
  const existing = await prisma.journey.findFirst({ where: { id: journeyId, organizationId: ctx.organizationId, siteId, archivedAt: null } });
  if (!existing) throw new NotFoundError('Journey not found');
  await prisma.$transaction(async (tx) => {
    await tx.journey.update({ where: { id: existing.id }, data: { archivedAt: new Date() } });
    // Schedules stop including the archived journey.
    const schedules = await tx.schedule.findMany({ where: { organizationId: ctx.organizationId, siteId, journeyIds: { has: existing.id } } });
    for (const s of schedules) {
      await tx.schedule.update({ where: { id: s.id }, data: { journeyIds: s.journeyIds.filter((id) => id !== existing.id) } });
    }
    await audit(tx, {
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      action: 'journey.archived',
      targetType: 'Journey',
      targetId: existing.id,
      metadata: { name: existing.name },
    });
  });
}
