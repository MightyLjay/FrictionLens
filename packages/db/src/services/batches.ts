// Test batches: one batch = every chosen persona × journey pair for one site.
// Used by the dashboard, the REST API, schedules and the CLI, so every entry point applies
// the same checks: verified site, plan limits, plan personas, and a safe target URL.
import {
  FREE_PLAN_PERSONA_SLUGS,
  canUsePersona,
  getPlanLimits,
  isRunFinished,
  type BatchTrigger,
  type UsageState,
} from '@fl/shared';
import { assertSafeTarget, getQueue, isVerifiedHost, UnsafeTargetError } from '@fl/shared/server';
import type { Run, TestBatch } from '../generated/prisma/client';
import { prisma } from '../index';
import { ForbiddenError, NotFoundError, UnavailableError, ValidationError } from '../tenant';
import { advisoryLock, audit } from './common';
import { sendUsageWarningIfNeeded } from './notifications';
import { ensureCurrentPeriod, refundRuns, reserveRuns } from './usage';

/** Hard ceiling on runs in one batch, whatever the plan allows. */
export const MAX_RUNS_PER_BATCH = 60;

export interface CreateBatchOptions {
  organizationId: string;
  siteId: string;
  triggeredBy: BatchTrigger;
  userId?: string | null;
  apiKeyId?: string | null;
  scheduleId?: string | null;
  journeyIds?: string[];
  personaIds?: string[];
  targetUrlOverride?: string | null;
  commitSha?: string | null;
  /** Add the runs to the queue (default). The CLI runs them in-process instead. */
  enqueue?: boolean;
}

export interface CreatedBatch {
  batch: TestBatch;
  runs: Run[];
  usage: UsageState;
  /** True when this batch took usage past 80% for the first time this period. */
  crossedWarning: boolean;
}

/** Normalizes a targetUrlOverride to origin + path and checks it is on the verified domain. */
export async function resolveTargetOverride(
  site: { baseUrl: string; verifiedWildcard: string | null },
  raw: string | null | undefined,
): Promise<string | null> {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ValidationError('targetUrlOverride is not a valid URL.');
  }
  if (!isVerifiedHost(url.hostname, site)) {
    throw new ValidationError(
      `targetUrlOverride must be on the verified domain${site.verifiedWildcard ? ` or match ${site.verifiedWildcard}` : ''}.`,
    );
  }
  try {
    await assertSafeTarget(url.toString());
  } catch (err) {
    if (err instanceof UnsafeTargetError) throw new ValidationError(err.message);
    throw err;
  }
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${path}`;
}

export async function createBatch(opts: CreateBatchOptions): Promise<CreatedBatch> {
  const site = await prisma.site.findFirst({ where: { id: opts.siteId, organizationId: opts.organizationId } });
  if (!site) throw new NotFoundError('Site not found');
  if (!site.verifiedAt) {
    throw new ForbiddenError('Verify that you own this site before running tests.');
  }
  const target = await resolveTargetOverride(site, opts.targetUrlOverride);

  // A deploy hook that names no journeys or personas uses the site's on-deploy schedule.
  if (opts.triggeredBy === 'API' && !opts.journeyIds?.length && !opts.personaIds?.length) {
    const onDeploy = await prisma.schedule.findFirst({
      where: { siteId: site.id, organizationId: opts.organizationId, trigger: 'DEPLOY', enabled: true },
      orderBy: { createdAt: 'asc' },
    });
    if (onDeploy) {
      opts = { ...opts, journeyIds: onDeploy.journeyIds, personaIds: onDeploy.personaIds, scheduleId: opts.scheduleId ?? onDeploy.id };
    }
  }

  const journeys = opts.journeyIds?.length
    ? await prisma.journey.findMany({
        where: {
          id: { in: [...new Set(opts.journeyIds)] },
          organizationId: opts.organizationId,
          archivedAt: null,
          OR: [{ siteId: site.id }, { siteId: null }],
        },
        orderBy: { createdAt: 'asc' },
      })
    : await prisma.journey.findMany({
        where: { organizationId: opts.organizationId, siteId: site.id, archivedAt: null, isTemplate: false },
        orderBy: { createdAt: 'asc' },
      });
  if (opts.journeyIds?.length && journeys.length !== new Set(opts.journeyIds).size) {
    throw new ValidationError('One or more journeys were not found for this site.');
  }
  if (!journeys.length) throw new ValidationError('Add at least one journey to this site first.');

  let org = await prisma.organization.findUniqueOrThrow({ where: { id: opts.organizationId } });
  const personas = opts.personaIds?.length
    ? await prisma.persona.findMany({
        where: {
          id: { in: [...new Set(opts.personaIds)] },
          archivedAt: null,
          OR: [{ organizationId: opts.organizationId }, { organizationId: null }],
        },
        orderBy: { createdAt: 'asc' },
      })
    : await prisma.persona.findMany({
        where: { organizationId: null, isBuiltIn: true, slug: { in: [...FREE_PLAN_PERSONA_SLUGS] } },
        orderBy: { createdAt: 'asc' },
      });
  if (opts.personaIds?.length && personas.length !== new Set(opts.personaIds).size) {
    throw new ValidationError('One or more personas were not found.');
  }
  if (!personas.length) throw new ValidationError('Pick at least one persona.');
  const notInPlan = personas.filter((p) => !canUsePersona(org.plan, p));
  if (notInPlan.length) {
    throw new ForbiddenError(
      `${notInPlan.map((p) => p.name).join(', ')} ${notInPlan.length === 1 ? 'is' : 'are'} not included in the ${getPlanLimits(org.plan).name} plan. Upgrade to use every persona.`,
    );
  }

  const pairs = journeys.flatMap((journey) => personas.map((persona) => ({ journey, persona })));
  if (pairs.length > MAX_RUNS_PER_BATCH) {
    throw new ValidationError(`A batch can have at most ${MAX_RUNS_PER_BATCH} runs. Pick fewer journeys or personas.`);
  }

  const created = await prisma.$transaction(async (tx) => {
    org = await ensureCurrentPeriod(tx, org);
    const usage = await reserveRuns(tx, org, pairs.length);
    const batch = await tx.testBatch.create({
      data: {
        organizationId: opts.organizationId,
        siteId: site.id,
        triggeredBy: opts.triggeredBy,
        commitSha: opts.commitSha ?? null,
        targetUrlOverride: target,
        scheduleId: opts.scheduleId ?? null,
        createdById: opts.userId ?? null,
        apiKeyId: opts.apiKeyId ?? null,
      },
    });
    const runs = await tx.run.createManyAndReturn({
      data: pairs.map(({ journey, persona }) => ({
        organizationId: opts.organizationId,
        batchId: batch.id,
        siteId: site.id,
        journeyId: journey.id,
        personaId: persona.id,
      })),
    });
    await audit(tx, {
      organizationId: opts.organizationId,
      userId: opts.userId,
      action: 'batch.created',
      targetType: 'TestBatch',
      targetId: batch.id,
      metadata: { runs: runs.length, triggeredBy: opts.triggeredBy, siteId: site.id, ...(target ? { target } : {}) },
    });
    return { batch, runs, usage };
  });

  if (opts.enqueue !== false) {
    try {
      await enqueueRuns(created.runs.map((r) => r.id), org.plan);
    } catch (err) {
      await failUnqueuedBatch(created.batch.id, opts.organizationId, created.runs.length);
      throw new UnavailableError(`The job queue is not reachable, so the tests could not start (${(err as Error).message}).`);
    }
  }

  if (created.usage.after.warning) await sendUsageWarningIfNeeded(opts.organizationId);

  return {
    batch: created.batch,
    runs: created.runs,
    usage: created.usage.after,
    crossedWarning: created.usage.after.warning && !created.usage.before.warning,
  };
}

export async function enqueueRuns(runIds: string[], plan: Parameters<typeof getPlanLimits>[0]): Promise<void> {
  if (!runIds.length) return;
  const queue = await getQueue('runs');
  const priority = getPlanLimits(plan).queuePriority;
  await queue.addBulk(
    runIds.map((runId) => ({
      name: 'run',
      data: { runId },
      // jobId = runId makes queueing idempotent. Two attempts: a crash is retried once (section 5.6).
      opts: { jobId: `run-${runId}`, attempts: 2, backoff: { type: 'fixed', delay: 15_000 }, priority },
    })),
  );
}

async function failUnqueuedBatch(batchId: string, organizationId: string, runCount: number): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.run.updateMany({
      where: { batchId, status: 'QUEUED' },
      data: { status: 'ERROR', outcomeReason: 'The job queue was not reachable.', errorMessage: 'Queue unavailable', finishedAt: new Date() },
    });
    await tx.testBatch.update({ where: { id: batchId }, data: { status: 'FAILED', finishedAt: new Date() } });
    await refundRuns(tx, organizationId, runCount);
  });
}

/**
 * Marks the batch finished once every run has finished. Returns the batch when this call
 * finished it (so exactly one caller builds the report), otherwise null.
 */
export async function finalizeBatchIfDone(batchId: string): Promise<TestBatch | null> {
  return prisma.$transaction(async (tx) => {
    await advisoryLock(tx, `batch:${batchId}`);
    const batch = await tx.testBatch.findUnique({ where: { id: batchId }, include: { runs: { select: { status: true } } } });
    if (!batch || batch.status === 'COMPLETED' || batch.status === 'FAILED' || batch.status === 'CANCELED') return null;
    if (!batch.runs.length || batch.runs.some((r) => !isRunFinished(r.status))) return null;
    const allCanceled = batch.runs.every((r) => r.status === 'CANCELED');
    const noneUseful = batch.runs.every((r) => r.status === 'ERROR' || r.status === 'CANCELED');
    return tx.testBatch.update({
      where: { id: batchId },
      data: { status: allCanceled ? 'CANCELED' : noneUseful ? 'FAILED' : 'COMPLETED', finishedAt: new Date() },
    });
  });
}

/** Cancels a queued or running run. Queued runs are refunded. */
export async function cancelRun(ctx: { organizationId: string; userId?: string | null }, runId: string): Promise<Run> {
  const run = await prisma.run.findFirst({ where: { id: runId, organizationId: ctx.organizationId } });
  if (!run) throw new NotFoundError('Run not found');
  if (isRunFinished(run.status)) return run;
  const wasQueued = run.status === 'QUEUED';
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.run.updateMany({
      where: { id: run.id, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'CANCELED', outcomeReason: 'Canceled by a team member.', finishedAt: new Date() },
    });
    if (changed.count && wasQueued) await refundRuns(tx, ctx.organizationId, 1);
    await audit(tx, { organizationId: ctx.organizationId, userId: ctx.userId, action: 'run.canceled', targetType: 'Run', targetId: run.id });
    return tx.run.findUniqueOrThrow({ where: { id: run.id } });
  });
  if (wasQueued) {
    const queue = await getQueue('runs').catch(() => null);
    await queue?.remove(`run-${run.id}`).catch(() => undefined);
  }
  await finalizeBatchIfDone(run.batchId);
  return updated;
}

/** Cancels every unfinished run of a batch. */
export async function cancelBatch(ctx: { organizationId: string; userId?: string | null }, batchId: string): Promise<void> {
  const batch = await prisma.testBatch.findFirst({ where: { id: batchId, organizationId: ctx.organizationId } });
  if (!batch) throw new NotFoundError('Batch not found');
  const runs = await prisma.run.findMany({ where: { batchId, status: { in: ['QUEUED', 'RUNNING'] } }, select: { id: true } });
  for (const r of runs) await cancelRun(ctx, r.id);
}

/**
 * Runs a finished run again in the same batch: its old steps are removed, the run is queued
 * again and counts as one more run against the plan. The batch report is rebuilt when the
 * batch finishes again.
 */
export async function retryRun(ctx: { organizationId: string; userId?: string | null }, runId: string): Promise<Run> {
  const run = await prisma.run.findFirst({ where: { id: runId, organizationId: ctx.organizationId }, include: { site: true } });
  if (!run) throw new NotFoundError('Run not found');
  if (!isRunFinished(run.status)) throw new ValidationError('This run has not finished yet.');
  if (!run.site.verifiedAt) throw new ForbiddenError('Verify that you own this site before running tests.');
  let org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
  const updated = await prisma.$transaction(async (tx) => {
    await advisoryLock(tx, `batch:${run.batchId}`);
    org = await ensureCurrentPeriod(tx, org);
    await reserveRuns(tx, org, 1);
    await tx.findingOccurrence.deleteMany({ where: { runId: run.id } });
    await tx.step.deleteMany({ where: { runId: run.id } });
    const reset = await tx.run.update({
      where: { id: run.id },
      data: {
        status: 'QUEUED',
        outcomeReason: null,
        errorMessage: null,
        stepsCount: 0,
        durationMs: null,
        avgConfusion: null,
        maxConfusion: null,
        tokensIn: 0,
        tokensOut: 0,
        costUsd: 0,
        videoUrl: null,
        traceUrl: null,
        pagesVisited: [],
        attempt: 0,
        startedAt: null,
        finishedAt: null,
      },
    });
    await tx.testBatch.update({ where: { id: run.batchId }, data: { status: 'RUNNING', finishedAt: null } });
    await audit(tx, { organizationId: ctx.organizationId, userId: ctx.userId, action: 'run.retried', targetType: 'Run', targetId: run.id });
    return reset;
  });
  const queue = await getQueue('runs');
  await queue.remove(`run-${run.id}`).catch(() => undefined);
  try {
    await enqueueRuns([run.id], org.plan);
  } catch (err) {
    await prisma.$transaction(async (tx) => {
      await tx.run.update({
        where: { id: run.id },
        data: { status: 'ERROR', outcomeReason: 'The job queue was not reachable.', errorMessage: 'Queue unavailable', finishedAt: new Date() },
      });
      await refundRuns(tx, ctx.organizationId, 1);
    });
    await finalizeBatchIfDone(run.batchId);
    throw new UnavailableError(`The job queue is not reachable (${(err as Error).message}).`);
  }
  return updated;
}
