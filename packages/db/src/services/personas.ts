// Custom personas (Growth and Agency plans). Built-in personas are read-only; a custom
// persona can start from one of them ("create from a template").
import { DEVICE_PRESETS, PersonaInputSchema, canCreateCustomPersona, getPlanLimits } from '@fl/shared';
import { randomAlphanumeric } from '@fl/shared/server';
import type { Persona, Prisma } from '../generated/prisma/client';
import { prisma } from '../index';
import { LimitError, NotFoundError, ValidationError } from '../tenant';
import { audit } from './common';
import { slugify } from './organizations';

type Ctx = { organizationId: string; userId?: string | null };

function personaData(raw: unknown) {
  const input = PersonaInputSchema.parse(raw);
  const device = DEVICE_PRESETS[input.devicePreset];
  if (!device) throw new ValidationError('Pick one of the listed devices.');
  return {
    name: input.name,
    age: input.age,
    summary: input.summary,
    techConfidence: input.techConfidence,
    patience: input.patience,
    deviceProfile: device as unknown as Prisma.InputJsonValue,
    network: input.network,
    cpuSlowdown: input.cpuSlowdown,
    locale: input.locale,
    timezone: input.timezone,
    zoomPercent: input.zoomPercent,
    inputMode: input.inputMode,
    traits: [...new Set(input.traits)],
  };
}

export async function createCustomPersona(ctx: Ctx, raw: unknown, basedOnId?: string | null): Promise<Persona> {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
  const existing = await prisma.persona.count({ where: { organizationId: ctx.organizationId, archivedAt: null } });
  if (!canCreateCustomPersona(org.plan, existing)) {
    const limit = getPlanLimits(org.plan).customPersonas;
    throw new LimitError(
      limit === 0
        ? `Custom personas are not included in the ${getPlanLimits(org.plan).name} plan.`
        : `Your plan includes ${limit} custom personas. Archive one or upgrade for more.`,
      limit === 0 ? 'GROWTH' : 'AGENCY',
    );
  }
  if (basedOnId) {
    const base = await prisma.persona.findFirst({ where: { id: basedOnId, OR: [{ organizationId: null }, { organizationId: ctx.organizationId }] } });
    if (!base) throw new NotFoundError('Persona not found');
  }
  const data = personaData(raw);
  const persona = await prisma.persona.create({
    data: {
      ...data,
      organizationId: ctx.organizationId,
      slug: `${slugify(data.name).slice(0, 30)}-${randomAlphanumeric(5).toLowerCase()}`,
      isBuiltIn: false,
      basedOnId: basedOnId ?? null,
    },
  });
  await audit(prisma, { organizationId: ctx.organizationId, userId: ctx.userId, action: 'persona.created', targetType: 'Persona', targetId: persona.id, metadata: { name: persona.name } });
  return persona;
}

export async function updateCustomPersona(ctx: Ctx, personaId: string, raw: unknown): Promise<Persona> {
  const existing = await prisma.persona.findFirst({ where: { id: personaId, organizationId: ctx.organizationId, archivedAt: null } });
  if (!existing) throw new NotFoundError('Persona not found');
  const persona = await prisma.persona.update({ where: { id: existing.id }, data: personaData(raw) });
  await audit(prisma, { organizationId: ctx.organizationId, userId: ctx.userId, action: 'persona.updated', targetType: 'Persona', targetId: persona.id, metadata: { name: persona.name } });
  return persona;
}

/** Archives a custom persona; past runs keep it, schedules stop using it. */
export async function archivePersona(ctx: Ctx, personaId: string): Promise<void> {
  const existing = await prisma.persona.findFirst({ where: { id: personaId, organizationId: ctx.organizationId, archivedAt: null } });
  if (!existing) throw new NotFoundError('Persona not found');
  await prisma.$transaction(async (tx) => {
    await tx.persona.update({ where: { id: existing.id }, data: { archivedAt: new Date() } });
    const schedules = await tx.schedule.findMany({ where: { organizationId: ctx.organizationId, personaIds: { has: existing.id } } });
    for (const s of schedules) {
      await tx.schedule.update({ where: { id: s.id }, data: { personaIds: s.personaIds.filter((id) => id !== existing.id) } });
    }
    await audit(tx, { organizationId: ctx.organizationId, userId: ctx.userId, action: 'persona.archived', targetType: 'Persona', targetId: existing.id, metadata: { name: existing.name } });
  });
}

/** The device preset key matching a stored device profile (for editing). */
export function devicePresetKey(profile: unknown): string {
  const p = profile as { viewport?: { width?: number; height?: number }; userAgent?: string } | null;
  const match = Object.entries(DEVICE_PRESETS).find(
    ([, d]) => d.viewport.width === p?.viewport?.width && d.viewport.height === p?.viewport?.height && d.userAgent === p?.userAgent,
  );
  return match?.[0] ?? 'desktop-1366';
}
