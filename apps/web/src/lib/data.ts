// Tenant-scoped loaders shared by several pages. Every query filters by organizationId.
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { prisma, scoped, scopedOrBuiltIn, type Persona, type Site, type TenantContext } from '@fl/db';
import { SEVERITY_RANK, canUsePersona, type Plan } from '@fl/shared';

export const getSite = cache(async (ctx: TenantContext, siteId: string): Promise<Site> => {
  const site = await prisma.site.findFirst({ where: scoped(ctx, { id: siteId }) });
  if (!site) notFound();
  return site;
});

export interface PersonaOption {
  persona: Persona;
  allowed: boolean;
}

/** Built-in and custom personas, marked with whether the plan allows them. */
export async function personaOptions(ctx: TenantContext, plan: Plan): Promise<PersonaOption[]> {
  const personas = await prisma.persona.findMany({
    where: scopedOrBuiltIn(ctx, { archivedAt: null }),
    orderBy: [{ isBuiltIn: 'desc' }, { createdAt: 'asc' }],
  });
  return personas.map((persona) => ({ persona, allowed: canUsePersona(plan, persona) }));
}

export function siteJourneys(ctx: TenantContext, siteId: string) {
  return prisma.journey.findMany({ where: scoped(ctx, { siteId, archivedAt: null }), orderBy: { createdAt: 'asc' } });
}

/** Open findings ranked by severity, then personas affected, then occurrences. */
export async function topOpenFindings(ctx: TenantContext, siteId: string, take: number) {
  const findings = await prisma.finding.findMany({
    where: scoped(ctx, { siteId, status: 'OPEN' }),
    orderBy: [{ lastSeenAt: 'desc' }],
    take: 500,
  });
  return findings
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        b.personasAffected.length - a.personasAffected.length ||
        b.occurrences - a.occurrences,
    )
    .slice(0, take);
}

/** The newest batch of a site with its runs (for the results matrix). */
export async function latestBatch(ctx: TenantContext, siteId: string) {
  return prisma.testBatch.findFirst({
    where: scoped(ctx, { siteId }),
    orderBy: { createdAt: 'desc' },
    include: {
      runs: { include: { persona: true, journey: true }, orderBy: { createdAt: 'asc' } },
      report: { select: { id: true } },
    },
  });
}
