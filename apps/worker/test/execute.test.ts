// The worker re-checks ownership when a queued run starts (section 7).
import { prisma } from '@fl/db';
import { createBatch } from '@fl/db/services';
import { describe, expect, it } from 'vitest';
import { createTenant, hasTestDb } from '../../../packages/db/test/fixtures';
import { executeRun } from '../src/runs/execute';

describe.skipIf(!hasTestDb())('executeRun', () => {
  it('refuses to run, and refunds, when the site lost its verification after queuing', async () => {
    const t = await createTenant();
    const { runs } = await createBatch({ organizationId: t.org.id, siteId: t.site.id, triggeredBy: 'MANUAL', enqueue: false });
    await prisma.site.update({ where: { id: t.site.id }, data: { verifiedAt: null } });

    const outcome = await executeRun(runs[0]!.id);
    expect(outcome).toMatchObject({ kind: 'finished', status: 'ERROR' });
    const run = await prisma.run.findUniqueOrThrow({ where: { id: runs[0]!.id } });
    expect(run).toMatchObject({ status: 'ERROR', stepsCount: 0 });
    expect(run.outcomeReason).toMatch(/no longer verified/);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: t.org.id } })).runsUsedThisPeriod).toBe(runs.length - 1);
  });
});
