// Built-in personas (section 6) and journey templates, written to the database by
// `pnpm db:seed`, the demo seed and the test setup. Safe to run repeatedly: existing rows
// are updated in place, so changes to the definitions reach existing databases.
import { BUILT_IN_PERSONAS, JOURNEY_TEMPLATES } from '@fl/shared';
import type { Prisma } from './generated/prisma/client';
import { prisma } from './index';

export async function seedBuiltInPersonas(db = prisma): Promise<number> {
  let count = 0;
  for (const p of BUILT_IN_PERSONAS) {
    const data = {
      slug: p.slug,
      name: p.name,
      age: p.age,
      summary: p.summary,
      techConfidence: p.techConfidence,
      patience: p.patience,
      deviceProfile: p.deviceProfile as unknown as Prisma.InputJsonValue,
      network: p.network,
      cpuSlowdown: p.cpuSlowdown,
      locale: p.locale,
      timezone: p.timezone,
      zoomPercent: p.zoomPercent,
      inputMode: p.inputMode,
      traits: p.traits,
      isBuiltIn: true,
      archivedAt: null,
    };
    const existing = await db.persona.findFirst({ where: { organizationId: null, slug: p.slug } });
    if (existing) await db.persona.update({ where: { id: existing.id }, data });
    else await db.persona.create({ data: { ...data, organizationId: null } });
    count++;
  }
  return count;
}

export async function seedJourneyTemplates(db = prisma): Promise<number> {
  let count = 0;
  for (const t of JOURNEY_TEMPLATES) {
    const data = {
      templateKey: t.key,
      name: t.name,
      goal: t.goal || t.description,
      startPath: t.startPath,
      successCriteria: t.successCriteria as unknown as Prisma.InputJsonValue,
      stopBeforePayment: t.stopBeforePayment,
      maxSteps: t.maxSteps,
      isTemplate: true,
    };
    const existing = await db.journey.findFirst({ where: { organizationId: null, isTemplate: true, templateKey: t.key } });
    if (existing) await db.journey.update({ where: { id: existing.id }, data });
    else await db.journey.create({ data: { ...data, organizationId: null, siteId: null } });
    count++;
  }
  return count;
}

export async function seedBuiltIns(db = prisma): Promise<{ personas: number; templates: number }> {
  return { personas: await seedBuiltInPersonas(db), templates: await seedJourneyTemplates(db) };
}
