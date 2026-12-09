// Tenant isolation in the service layer: an organization can never read or change another
// organization's sites, runs, findings, keys or webhooks, even with the right ids.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/index';
import { cancelBatch, cancelRun, createBatch, retryRun } from '../src/services/batches';
import { recordRunFindings, setFindingStatus } from '../src/services/findings';
import { authenticateApiKey, createApiKey, createWebhook, deleteWebhook, revokeApiKey } from '../src/services/integrations';
import { verifySite } from '../src/services/sites';
import { createFinishedRuns, createTenant, hasTestDb } from './fixtures';

describe.skipIf(!hasTestDb())('tenant isolation (services)', () => {
  it('refuses cross-organization ids everywhere', async () => {
    const a = await createTenant({ plan: 'GROWTH' });
    const b = await createTenant({ plan: 'GROWTH' });
    const { batch, runs } = await createFinishedRuns(a, ['jordan']);
    const run = runs[0]!;
    const { created } = await recordRunFindings(run.id, [
      {
        source: 'AUTOMATIC',
        category: 'ACCESSIBILITY',
        severity: 'HIGH',
        title: 'No focus outline',
        description: 'x',
        suggestedFix: 'y',
        pageUrl: `${a.site.baseUrl}/`,
        stepIndex: null,
        ruleId: 'focus-visible',
        evidence: {},
      },
    ]);

    // B tries to queue tests on A's site, act on A's runs and findings, and re-verify A's site.
    await expect(createBatch({ organizationId: b.org.id, siteId: a.site.id, triggeredBy: 'API', enqueue: false })).rejects.toMatchObject({ status: 404 });
    await expect(cancelRun(b.ctx, run.id)).rejects.toMatchObject({ status: 404 });
    await expect(cancelBatch(b.ctx, batch.id)).rejects.toMatchObject({ status: 404 });
    await expect(retryRun(b.ctx, run.id)).rejects.toMatchObject({ status: 404 });
    await expect(setFindingStatus(b.ctx, created, 'RESOLVED')).rejects.toMatchObject({ status: 404 });
    await expect(verifySite(b.ctx, a.site.id)).rejects.toMatchObject({ status: 404 });

    // A batch naming A's journeys under B's own site is refused too.
    const aJourney = await prisma.journey.findFirstOrThrow({ where: { siteId: a.site.id } });
    await expect(
      createBatch({ organizationId: b.org.id, siteId: b.site.id, triggeredBy: 'API', journeyIds: [aJourney.id], enqueue: false }),
    ).rejects.toThrow(/journeys were not found/);

    // Nothing of A's changed.
    expect((await prisma.finding.findUniqueOrThrow({ where: { id: created[0]! } })).status).toBe('OPEN');
    expect((await prisma.run.findUniqueOrThrow({ where: { id: run.id } })).status).toBe('ABANDONED');
  });

  it('scopes API keys and webhooks to their organization', async () => {
    const a = await createTenant({ plan: 'GROWTH' });
    const b = await createTenant({ plan: 'GROWTH' });
    const { apiKey, key } = await createApiKey(a.ctx, { name: 'CI' });
    const auth = await authenticateApiKey(key);
    expect(auth?.ctx).toEqual({ organizationId: a.org.id, userId: null, role: 'MEMBER' });
    expect(await authenticateApiKey(`${key.slice(0, -1)}x`)).toBeNull();

    await expect(revokeApiKey(b.ctx, apiKey.id)).rejects.toMatchObject({ status: 404 });
    expect(await authenticateApiKey(key)).not.toBeNull();

    const { webhook } = await createWebhook(a.ctx, { url: 'https://hooks.example.test/fl', events: ['batch.completed'] });
    await expect(deleteWebhook(b.ctx, webhook.id)).rejects.toMatchObject({ status: 404 });
    expect(await prisma.webhook.count({ where: { id: webhook.id } })).toBe(1);

    await revokeApiKey(a.ctx, apiKey.id);
    expect(await authenticateApiKey(key)).toBeNull();
  });
});
