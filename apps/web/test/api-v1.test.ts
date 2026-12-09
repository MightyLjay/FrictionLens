// Section 14: tenant isolation through the public REST API. The route handlers are called
// directly with Request objects, against the isolated test database.
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@fl/db';
import { createApiKey } from '@fl/db/services';
import { recordRunFindings } from '../../../packages/db/src/services/findings';
import { createFinishedRuns, createTenant, hasTestDb, type Tenant } from '../../../packages/db/test/fixtures';
import { GET as getBatch } from '@/app/api/v1/batches/[batchId]/route';
import { PATCH as patchFinding } from '@/app/api/v1/findings/[findingId]/route';
import { POST as postBatch } from '@/app/api/v1/sites/[siteId]/batches/route';
import { GET as listFindings } from '@/app/api/v1/sites/[siteId]/findings/route';

const BASE = 'http://localhost:3000/api/v1';

function req(path: string, key: string | null, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (key) headers.set('authorization', `Bearer ${key}`);
  if (init.body) headers.set('content-type', 'application/json');
  return new Request(`${BASE}${path}`, { ...init, headers });
}
const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });

interface Org {
  t: Tenant;
  key: string;
  batchId: string;
  findingId: string;
}

async function orgWithData(): Promise<Org> {
  const t = await createTenant({ plan: 'GROWTH' });
  const { key } = await createApiKey(t.ctx, { name: 'CI' });
  const { batch, runs } = await createFinishedRuns(t, ['jordan']);
  const { created } = await recordRunFindings(runs[0]!.id, [
    {
      source: 'AI',
      category: 'UNEXPECTED_COST',
      severity: 'HIGH',
      title: 'A handling fee appears on the review step',
      description: 'A $7.99 handling fee appears only at review.',
      suggestedFix: 'Show it in the cart.',
      pageUrl: `${t.site.baseUrl}/checkout/review`,
      stepIndex: null,
      evidence: {},
    },
  ]);
  return { t, key, batchId: batch.id, findingId: created[0]! };
}

describe.skipIf(!hasTestDb())('REST API v1', () => {
  let a: Org;
  let b: Org;
  beforeAll(async () => {
    a = await orgWithData();
    b = await orgWithData();
  });

  it('requires a valid API key', async () => {
    const none = await listFindings(req(`/sites/${a.t.site.id}/findings`, null), params({ siteId: a.t.site.id }));
    expect(none.status).toBe(401);
    expect(none.headers.get('www-authenticate')).toContain('Bearer');
    const bogus = await listFindings(req(`/sites/${a.t.site.id}/findings`, 'fl_not_a_real_key_000000000000'), params({ siteId: a.t.site.id }));
    expect(bogus.status).toBe(401);
  });

  it('lists only the caller’s own findings', async () => {
    const res = await listFindings(req(`/sites/${a.t.site.id}/findings`, a.key), params({ siteId: a.t.site.id }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string }[] };
    expect(body.data.map((f) => f.id)).toEqual([a.findingId]);
  });

  it('returns 404 for another organization’s site, batch and finding', async () => {
    const site = await listFindings(req(`/sites/${b.t.site.id}/findings`, a.key), params({ siteId: b.t.site.id }));
    expect(site.status).toBe(404);
    const batch = await getBatch(req(`/batches/${b.batchId}`, a.key), params({ batchId: b.batchId }));
    expect(batch.status).toBe(404);
    const finding = await patchFinding(
      req(`/findings/${b.findingId}`, a.key, { method: 'PATCH', body: JSON.stringify({ status: 'RESOLVED' }) }),
      params({ findingId: b.findingId }),
    );
    expect(finding.status).toBe(404);
    expect((await prisma.finding.findUniqueOrThrow({ where: { id: b.findingId } })).status).toBe('OPEN');
    const run = await postBatch(req(`/sites/${b.t.site.id}/batches`, a.key, { method: 'POST', body: JSON.stringify({}) }), params({ siteId: b.t.site.id }));
    expect(run.status).toBe(404);
    expect(await prisma.testBatch.count({ where: { siteId: b.t.site.id } })).toBe(1);
  });

  it('lets the owner update its own finding', async () => {
    const res = await patchFinding(
      req(`/findings/${a.findingId}`, a.key, { method: 'PATCH', body: JSON.stringify({ status: 'RESOLVED' }) }),
      params({ findingId: a.findingId }),
    );
    expect(res.status).toBe(200);
    expect((await prisma.finding.findUniqueOrThrow({ where: { id: a.findingId } })).status).toBe('RESOLVED');
  });

  it('refuses keys of an organization whose plan has no API access', async () => {
    const c = await orgWithData();
    await prisma.organization.update({ where: { id: c.t.org.id }, data: { plan: 'FREE' } });
    const res = await listFindings(req(`/sites/${c.t.site.id}/findings`, c.key), params({ siteId: c.t.site.id }));
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('plan_upgrade_required');
  });
});
