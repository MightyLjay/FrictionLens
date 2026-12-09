// Test data for the database suites (used by @fl/db, the worker and the web app tests).
import { randomBytes } from 'node:crypto';
import type { Plan } from '@fl/shared';
import { prisma, type Organization, type Persona, type Run, type Site, type TestBatch, type User } from '../src/index';
import { seedBuiltIns } from '../src/seed-data';
import { createOrganization } from '../src/services/organizations';
import { addTemplateJourneys } from '../src/services/sites';

/** True when the test database is available (see test-support/db-global-setup.ts). */
export const hasTestDb = (): boolean => process.env.FL_TEST_DB === '1';

export const uid = (): string => randomBytes(5).toString('hex');

export interface Tenant {
  user: User;
  org: Organization;
  site: Site;
  ctx: { organizationId: string; userId: string; role: 'OWNER' };
}

/** A user who owns an organization with one verified e-commerce site and its two template journeys. */
export async function createTenant(opts: { plan?: Plan; verified?: boolean; baseUrl?: string } = {}): Promise<Tenant> {
  await seedBuiltIns();
  const id = uid();
  const user = await prisma.user.create({ data: { email: `owner-${id}@example.test`, name: `Owner ${id}` } });
  let org = await createOrganization({ name: `Org ${id}`, ownerUserId: user.id });
  if (opts.plan && opts.plan !== 'FREE') org = await prisma.organization.update({ where: { id: org.id }, data: { plan: opts.plan } });
  const site = await prisma.site.create({
    data: {
      organizationId: org.id,
      name: `Site ${id}`,
      baseUrl: opts.baseUrl ?? `https://shop-${id}.example.test`,
      siteType: 'ECOMMERCE',
      environment: 'STAGING',
      verificationToken: `tok-${id}`,
      verifiedAt: opts.verified === false ? null : new Date(),
    },
  });
  const ctx = { organizationId: org.id, userId: user.id, role: 'OWNER' as const };
  await addTemplateJourneys(ctx, site.id, ['reach-checkout', 'find-return-policy']);
  return { user, org, site, ctx };
}

export async function builtInPersona(slug: string): Promise<Persona> {
  return prisma.persona.findFirstOrThrow({ where: { slug, organizationId: null, isBuiltIn: true } });
}

/** A finished batch with one finished run per persona slug (no queue involved). */
export async function createFinishedRuns(
  tenant: Tenant,
  slugs: string[] = ['jordan'],
  opts: { finishedAt?: Date; status?: Run['status'] } = {},
): Promise<{ batch: TestBatch; runs: Run[] }> {
  const journey = await prisma.journey.findFirstOrThrow({ where: { siteId: tenant.site.id, organizationId: tenant.org.id } });
  const finishedAt = opts.finishedAt ?? new Date();
  const batch = await prisma.testBatch.create({
    data: { organizationId: tenant.org.id, siteId: tenant.site.id, triggeredBy: 'MANUAL', status: 'COMPLETED', finishedAt },
  });
  const runs: Run[] = [];
  for (const slug of slugs) {
    const persona = await builtInPersona(slug);
    runs.push(
      await prisma.run.create({
        data: {
          organizationId: tenant.org.id,
          batchId: batch.id,
          siteId: tenant.site.id,
          journeyId: journey.id,
          personaId: persona.id,
          status: opts.status ?? 'ABANDONED',
          startedAt: new Date(finishedAt.getTime() - 60_000),
          finishedAt,
          durationMs: 60_000,
        },
      }),
    );
  }
  return { batch, runs };
}

/** One recorded step for a run, with a screenshot URL. */
export async function addStep(run: Run, index = 0, screenshotUrl: string | null = null) {
  return prisma.step.create({
    data: {
      organizationId: run.organizationId,
      runId: run.id,
      index,
      url: 'https://shop.example.test/cart',
      observation: 'A cart page.',
      thought: 'Where is checkout?',
      feeling: 'unsure',
      confusion: 6,
      action: { type: 'click', targetId: 1, reason: 'Checkout' },
      actionResult: 'OK',
      consoleErrors: [],
      failedRequests: [],
      timingsMs: { settle: 0, checks: 0, llm: 0, action: 0, total: 0 },
      screenshotUrl,
    },
  });
}
