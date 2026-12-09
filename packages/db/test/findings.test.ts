// Cross-run deduplication and regression detection (phase 5 acceptance).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/index';
import { recordRunFindings, setFindingStatus, type FindingToRecord } from '../src/services/findings';
import { createFinishedRuns, createTenant, hasTestDb } from './fixtures';

const hiddenFee = (title: string): FindingToRecord => ({
  source: 'AI',
  category: 'UNEXPECTED_COST',
  severity: 'HIGH',
  title,
  description: 'A handling fee appeared on the review step.',
  suggestedFix: 'Show the fee in the cart.',
  pageUrl: 'https://shop.example.test/checkout/review',
  stepIndex: null,
  evidence: {},
});

const contrast: FindingToRecord = {
  source: 'AUTOMATIC',
  category: 'ACCESSIBILITY',
  severity: 'MEDIUM',
  title: 'Elements must meet minimum color contrast ratio thresholds',
  description: 'axe color-contrast',
  suggestedFix: 'Darken the text.',
  pageUrl: 'https://shop.example.test/checkout/shipping',
  stepIndex: null,
  ruleId: 'axe:color-contrast',
  target: '#proceed',
  evidence: {},
};

describe.skipIf(!hasTestDb())('recordRunFindings', () => {
  it('merges the same problem found by two personas into one finding', async () => {
    const t = await createTenant();
    const { runs } = await createFinishedRuns(t, ['jordan', 'margaret']);
    const a = await recordRunFindings(runs[0]!.id, [hiddenFee('A $7.99 handling fee appears on the review step'), contrast]);
    const b = await recordRunFindings(runs[1]!.id, [hiddenFee('Surprise handling fee appears at the review step'), contrast]);
    expect(a.created).toHaveLength(2);
    expect(b.created).toHaveLength(0);
    expect(b.updated).toHaveLength(2);

    const findings = await prisma.finding.findMany({ where: { siteId: t.site.id }, orderBy: { category: 'asc' } });
    expect(findings).toHaveLength(2);
    for (const f of findings) {
      expect(f.occurrences).toBe(2);
      expect(f.personasAffected.sort()).toEqual(['Jordan', 'Margaret']);
    }
  });

  it('marks a resolved finding that comes back as regressed and reopens it', async () => {
    const t = await createTenant();
    const first = await createFinishedRuns(t, ['jordan']);
    const { created } = await recordRunFindings(first.runs[0]!.id, [contrast]);
    await setFindingStatus(t.ctx, created, 'RESOLVED');
    expect((await prisma.finding.findUniqueOrThrow({ where: { id: created[0]! } })).status).toBe('RESOLVED');

    const second = await createFinishedRuns(t, ['jordan']);
    const again = await recordRunFindings(second.runs[0]!.id, [contrast]);
    expect(again.regressed).toEqual(created);
    const f = await prisma.finding.findUniqueOrThrow({ where: { id: created[0]! } });
    expect(f).toMatchObject({ status: 'OPEN', regressed: true, resolvedAt: null, lastBatchId: second.batch.id });

    // Resolving again clears the flag.
    await setFindingStatus(t.ctx, created, 'RESOLVED');
    expect((await prisma.finding.findUniqueOrThrow({ where: { id: created[0]! } })).regressed).toBe(false);
  });

  it('keeps ignored findings ignored', async () => {
    const t = await createTenant();
    const first = await createFinishedRuns(t, ['jordan']);
    const { created } = await recordRunFindings(first.runs[0]!.id, [contrast]);
    await setFindingStatus(t.ctx, created, 'IGNORED');
    const second = await createFinishedRuns(t, ['jordan']);
    const again = await recordRunFindings(second.runs[0]!.id, [contrast]);
    expect(again.regressed).toEqual([]);
    expect((await prisma.finding.findUniqueOrThrow({ where: { id: created[0]! } })).status).toBe('IGNORED');
  });
});
