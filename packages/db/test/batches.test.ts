// Queuing rules shared by the dashboard, the REST API and schedules: verified sites only,
// plan run limits, plan personas.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/index';
import { createBatch } from '../src/services/batches';
import { LimitError } from '../src/tenant';
import { builtInPersona, createTenant, hasTestDb } from './fixtures';

describe.skipIf(!hasTestDb())('createBatch', () => {
  it('refuses unverified sites', async () => {
    const t = await createTenant({ verified: false });
    await expect(createBatch({ organizationId: t.org.id, siteId: t.site.id, triggeredBy: 'MANUAL', enqueue: false })).rejects.toThrow(/Verify that you own/);
    expect(await prisma.run.count({ where: { organizationId: t.org.id } })).toBe(0);
  });

  it('queues every journey × the four Free personas, then blocks at the monthly limit', async () => {
    const t = await createTenant();
    const first = await createBatch({ organizationId: t.org.id, siteId: t.site.id, triggeredBy: 'MANUAL', userId: t.user.id, enqueue: false });
    expect(first.runs).toHaveLength(8);
    expect(first.usage).toMatchObject({ used: 8, limit: 8, blocked: true });

    const attempt = createBatch({ organizationId: t.org.id, siteId: t.site.id, triggeredBy: 'MANUAL', enqueue: false });
    await expect(attempt).rejects.toBeInstanceOf(LimitError);
    await expect(attempt).rejects.toMatchObject({ status: 402, upgradeTo: 'STARTER' });
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: t.org.id } })).runsUsedThisPeriod).toBe(8);
  });

  it('keeps Free organizations to the Free personas; an upgrade lifts both limits', async () => {
    const t = await createTenant();
    const alex = await builtInPersona('alex');
    await expect(createBatch({ organizationId: t.org.id, siteId: t.site.id, triggeredBy: 'MANUAL', personaIds: [alex.id], enqueue: false })).rejects.toThrow(/not included in the Free plan/);

    await prisma.organization.update({ where: { id: t.org.id }, data: { plan: 'STARTER', runsUsedThisPeriod: 8 } });
    const batch = await createBatch({ organizationId: t.org.id, siteId: t.site.id, triggeredBy: 'MANUAL', personaIds: [alex.id], enqueue: false });
    expect(batch.runs).toHaveLength(2);
    expect(batch.usage).toMatchObject({ used: 10, limit: 60 });
  });

  it('only accepts a target override on the verified domain', async () => {
    const t = await createTenant({ plan: 'GROWTH' });
    await expect(
      createBatch({ organizationId: t.org.id, siteId: t.site.id, triggeredBy: 'API', targetUrlOverride: 'https://evil.example.test/', enqueue: false }),
    ).rejects.toThrow(/verified domain/);
  });
});
