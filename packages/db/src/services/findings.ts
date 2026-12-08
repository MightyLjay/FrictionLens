// Cross-run deduplication of findings (section 4, Phase 5). The same problem found by
// several personas or in several batches becomes one Finding row; a resolved finding that
// shows up again is reopened and marked regressed.
import { compareSeverity, type FindingCategory, type FindingStatus, type Severity } from '@fl/shared';
import { elementKey, findingFingerprint, findSimilarFinding, type SimilarityCandidate } from '@fl/shared/server';
import type { Finding } from '../generated/prisma/client';
import { jsonValue } from '../json';
import { prisma } from '../index';
import { NotFoundError } from '../tenant';
import { advisoryLock, audit } from './common';

/** A finding produced by one run (the engine's RawFinding has this shape). */
export interface FindingToRecord {
  source: 'AI' | 'AUTOMATIC';
  category: FindingCategory;
  severity: Severity;
  title: string;
  description: string;
  suggestedFix: string;
  pageUrl: string;
  stepIndex: number | null;
  ruleId?: string;
  target?: string;
  siteWide?: boolean;
  element?: { role: string; name: string } | null;
  evidence: object;
}

export interface RecordFindingsResult {
  created: string[];
  regressed: string[];
  updated: string[];
}

function moreSevere(a: Severity, b: Severity): Severity {
  return compareSeverity(a, b) <= 0 ? a : b;
}

export function fingerprintFor(f: FindingToRecord): string {
  return findingFingerprint({
    category: f.category,
    pageUrl: f.pageUrl,
    ruleId: f.ruleId ?? null,
    target: f.target ?? null,
    siteWide: f.siteWide ?? false,
    element: f.element ?? null,
    title: f.title,
  });
}

/** Saves a run's findings, merging them with the site's existing findings. */
export async function recordRunFindings(runId: string, findings: FindingToRecord[]): Promise<RecordFindingsResult> {
  const result: RecordFindingsResult = { created: [], regressed: [], updated: [] };
  if (!findings.length) return result;
  const run = await prisma.run.findUniqueOrThrow({
    where: { id: runId },
    include: { persona: { select: { name: true, slug: true } }, steps: { select: { id: true, index: true } } },
  });
  const stepIds = new Map(run.steps.map((s) => [s.index, s.id]));
  const now = new Date();

  await prisma.$transaction(
    async (tx) => {
      await advisoryLock(tx, `findings:${run.siteId}`);
      const candidates: (SimilarityCandidate & { id: string })[] = await tx.finding.findMany({
        where: { siteId: run.siteId, source: 'AI' },
        select: { id: true, category: true, pageUrl: true, title: true, elementKey: true, source: true },
      });
      const touched = new Set<string>();

      for (const f of findings) {
        const fingerprint = fingerprintFor(f);
        const elKey = elementKey(f.element ?? null);
        const stepId = f.stepIndex != null ? (stepIds.get(f.stepIndex) ?? null) : null;

        let existing: Finding | null = await tx.finding.findUnique({
          where: { siteId_fingerprint: { siteId: run.siteId, fingerprint } },
        });
        if (!existing && f.source === 'AI') {
          const similar = findSimilarFinding(candidates, { category: f.category, pageUrl: f.pageUrl, title: f.title, elementKey: elKey });
          if (similar) existing = await tx.finding.findUnique({ where: { id: similar.id } });
        }

        if (existing && touched.has(existing.id)) {
          // The same problem twice in one run: one occurrence, keep the worse severity.
          const severity = moreSevere(existing.severity, f.severity);
          if (severity !== existing.severity) await tx.finding.update({ where: { id: existing.id }, data: { severity } });
          continue;
        }

        if (existing) {
          touched.add(existing.id);
          const regressed = existing.status === 'RESOLVED';
          await tx.finding.update({
            where: { id: existing.id },
            data: {
              occurrences: { increment: 1 },
              personasAffected: [...new Set([...existing.personasAffected, run.persona.name])],
              lastSeenAt: now,
              runId: run.id,
              stepId,
              lastBatchId: run.batchId,
              severity: moreSevere(existing.severity, f.severity),
              ...(regressed ? { status: 'OPEN' as const, regressed: true, resolvedAt: null } : {}),
            },
          });
          await tx.findingOccurrence.upsert({
            where: { findingId_runId: { findingId: existing.id, runId: run.id } },
            create: {
              organizationId: run.organizationId,
              findingId: existing.id,
              runId: run.id,
              batchId: run.batchId,
              stepId,
              personaSlug: run.persona.slug,
              severity: f.severity,
              wasRegression: regressed,
            },
            update: {},
          });
          (regressed ? result.regressed : result.updated).push(existing.id);
          continue;
        }

        const created = await tx.finding.create({
          data: {
            organizationId: run.organizationId,
            siteId: run.siteId,
            runId: run.id,
            stepId,
            fingerprint,
            category: f.category,
            severity: f.severity,
            source: f.source,
            title: f.title,
            description: f.description,
            evidence: jsonValue(f.evidence),
            suggestedFix: f.suggestedFix,
            pageUrl: f.pageUrl,
            elementKey: elKey,
            personasAffected: [run.persona.name],
            firstSeenAt: now,
            lastSeenAt: now,
            firstBatchId: run.batchId,
            lastBatchId: run.batchId,
          },
        });
        touched.add(created.id);
        if (f.source === 'AI') {
          candidates.push({ id: created.id, category: f.category, pageUrl: f.pageUrl, title: f.title, elementKey: elKey, source: 'AI' });
        }
        await tx.findingOccurrence.create({
          data: {
            organizationId: run.organizationId,
            findingId: created.id,
            runId: run.id,
            batchId: run.batchId,
            stepId,
            personaSlug: run.persona.slug,
            severity: f.severity,
          },
        });
        result.created.push(created.id);
      }
    },
    { timeout: 60_000, maxWait: 30_000 },
  );
  return result;
}

/** Changes the status of findings. Resolving clears the regressed flag. */
export async function setFindingStatus(
  ctx: { organizationId: string; userId?: string | null },
  findingIds: string[],
  status: FindingStatus,
): Promise<number> {
  const ids = [...new Set(findingIds)];
  const owned = await prisma.finding.findMany({ where: { id: { in: ids }, organizationId: ctx.organizationId }, select: { id: true } });
  if (!owned.length) throw new NotFoundError('Finding not found');
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.finding.updateMany({
      where: { id: { in: owned.map((f) => f.id) }, organizationId: ctx.organizationId },
      data: status === 'RESOLVED' ? { status, resolvedAt: now, regressed: false } : { status, resolvedAt: null },
    });
    for (const f of owned) {
      await audit(tx, {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        action: `finding.${status.toLowerCase()}`,
        targetType: 'Finding',
        targetId: f.id,
        metadata: { status },
      });
    }
  });
  return owned.length;
}
