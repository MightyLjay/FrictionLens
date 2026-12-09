// Phase 7: a finished batch sends a signed batch.completed webhook that the receiver can verify.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { prisma } from '@fl/db';
import { createWebhook, recordRunFindings } from '@fl/db/services';
import { SIGNATURE_HEADER, verifyWebhookSignature } from '@fl/shared/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFinishedRuns, createTenant, hasTestDb } from '../../../packages/db/test/fixtures';
import { notifyBatchReported } from '../src/notify';
import { buildReportForBatch } from '../src/reports/build';
import { deliverWebhook } from '../src/webhooks';

interface Received {
  headers: http.IncomingHttpHeaders;
  body: string;
}

describe.skipIf(!hasTestDb())('webhooks', () => {
  const received: Received[] = [];
  let server: http.Server;
  let url = '';
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        res.writeHead(204).end();
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hooks/frictionlens`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('builds the report and delivers a verifiable batch.completed event', async () => {
    const t = await createTenant({ plan: 'GROWTH' });
    const { secret } = await createWebhook(t.ctx, { url, events: ['batch.completed', 'finding.created'] });
    const { batch, runs } = await createFinishedRuns(t, ['jordan', 'margaret']);
    await recordRunFindings(runs[0]!.id, [
      {
        source: 'AUTOMATIC',
        category: 'ACCESSIBILITY',
        severity: 'HIGH',
        title: 'Focus outline removed',
        description: 'x',
        suggestedFix: 'y',
        pageUrl: `${t.site.baseUrl}/`,
        stepIndex: null,
        ruleId: 'focus-visible',
        siteWide: true,
        evidence: {},
      },
    ]);

    const report = await buildReportForBatch(batch.id);
    await notifyBatchReported(report.id);
    const deliveries = await prisma.webhookDelivery.findMany({ where: { organizationId: t.org.id }, orderBy: { createdAt: 'asc' } });
    expect(deliveries.map((d) => d.event).sort()).toEqual(['batch.completed', 'finding.created']);

    for (const d of deliveries) await deliverWebhook(d.id, 1, true);
    expect(received).toHaveLength(2);
    const completed = received.find((r) => r.headers['x-frictionlens-event'] === 'batch.completed')!;
    expect(verifyWebhookSignature(secret, completed.body, completed.headers[SIGNATURE_HEADER.toLowerCase()] as string)).toBe(true);
    expect(verifyWebhookSignature('whsec_wrong', completed.body, completed.headers[SIGNATURE_HEADER.toLowerCase()] as string)).toBe(false);
    const payload = JSON.parse(completed.body);
    expect(payload).toMatchObject({ event: 'batch.completed', data: { batch: { id: batch.id, siteId: t.site.id }, report: { id: report.id }, newFindings: 1 } });
    expect(completed.headers['x-frictionlens-delivery']).toBe(deliveries.find((d) => d.event === 'batch.completed')!.id);

    const after = await prisma.webhookDelivery.findMany({ where: { organizationId: t.org.id } });
    expect(after.every((d) => d.status === 'SUCCEEDED' && d.responseStatus === 204)).toBe(true);
  });

  it('does not send webhooks for plans without them', async () => {
    const t = await createTenant({ plan: 'STARTER' });
    await prisma.webhook.create({ data: { organizationId: t.org.id, url, events: ['batch.completed'], secret: 'whsec_plain' } });
    const { batch } = await createFinishedRuns(t, ['jordan']);
    const report = await buildReportForBatch(batch.id);
    await notifyBatchReported(report.id);
    expect(await prisma.webhookDelivery.count({ where: { organizationId: t.org.id } })).toBe(0);
  });
});
