// Runs one persona × journey pair end to end: claim the run (at most 3 at once per site),
// drive the engine, upload video and trace, save metrics, deduplicate findings, record
// usage, and finish the batch when this was its last run.
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { isNotConfiguredError, llmStatus, runAgent, type LlmProvider, type RunResult } from '@fl/agent';
import { prisma } from '@fl/db';
import { advisoryLock, finalizeBatchIfDone, recordRunFindings, refundRuns } from '@fl/db/services';
import { createLogger, getQueue, storage, storageKeys, type Logger } from '@fl/shared/server';
import { sharedProvider } from '../llm';
import { buildRunConfig, loadCredentials, loadRun, runWorkDir, type RunWithRelations } from './config';
import { DbSink } from './sink';

/** Polite crawling (section 7): at most this many runs at once against one site. */
export const MAX_RUNS_PER_SITE = 3;

export type ExecuteOutcome =
  | { kind: 'finished'; status: string; runId: string }
  | { kind: 'skipped'; reason: string }
  | { kind: 'delayed'; reason: string }
  | { kind: 'retry'; error: string };

export interface ExecuteOptions {
  llm?: LlmProvider;
  log?: Logger;
  /** 1-based attempt number and the queue's maximum, to decide whether a crash is retried. */
  attempt?: number;
  maxAttempts?: number;
  /** Skip enqueueing the report when the batch finishes (the CLI builds it in-process). */
  skipReportQueue?: boolean;
}

const NOT_CONFIGURED_REASON =
  'The AI provider is not configured. Set ANTHROPIC_API_KEY in .env (or run `ant auth login` on the worker machine) and retry.';

type Claim = 'claimed' | 'busy' | 'gone';

async function claimRun(run: RunWithRelations): Promise<Claim> {
  return prisma.$transaction(async (tx) => {
    await advisoryLock(tx, `site-runs:${run.siteId}`);
    const running = await tx.run.count({ where: { siteId: run.siteId, status: 'RUNNING', id: { not: run.id } } });
    if (running >= MAX_RUNS_PER_SITE) return 'busy';
    const now = new Date();
    const updated = await tx.run.updateMany({
      where: { id: run.id, status: { in: ['QUEUED', 'RUNNING'] } },
      data: {
        status: 'RUNNING',
        startedAt: now,
        finishedAt: null,
        attempt: { increment: 1 },
        outcomeReason: null,
        errorMessage: null,
        stepsCount: 0,
        tokensIn: 0,
        tokensOut: 0,
        costUsd: 0,
      },
    });
    if (!updated.count) return 'gone';
    // Leftovers of an attempt that crashed part-way.
    await tx.findingOccurrence.deleteMany({ where: { runId: run.id } });
    await tx.step.deleteMany({ where: { runId: run.id } });
    await tx.testBatch.updateMany({ where: { id: run.batchId, status: 'QUEUED' }, data: { status: 'RUNNING', startedAt: now } });
    return 'claimed';
  });
}

async function finishWithoutRunning(run: RunWithRelations, reason: string, errorMessage: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.run.update({
      where: { id: run.id },
      data: { status: 'ERROR', outcomeReason: reason, errorMessage, finishedAt: new Date(), durationMs: 0 },
    });
    await refundRuns(tx, run.organizationId, 1);
  });
}

async function uploadMedia(run: RunWithRelations, result: RunResult, log: Logger): Promise<{ videoUrl: string | null; traceUrl: string | null }> {
  const out = { videoUrl: null as string | null, traceUrl: null as string | null };
  if (result.videoPath && existsSync(result.videoPath)) {
    const key = storageKeys.video(run.organizationId, run.id);
    try {
      await storage().putFile(key, result.videoPath, 'video/webm');
      out.videoUrl = key;
    } catch (err) {
      log.warn({ err: (err as Error).message }, 'video upload failed');
    }
  }
  if (result.tracePath && existsSync(result.tracePath)) {
    const key = storageKeys.trace(run.organizationId, run.id);
    try {
      await storage().putFile(key, result.tracePath, 'application/zip');
      out.traceUrl = key;
    } catch (err) {
      log.warn({ err: (err as Error).message }, 'trace upload failed');
    }
  }
  return out;
}

/** Called after every finished run: when the batch is done, queue its report. */
export async function afterRunFinished(batchId: string, opts: { skipReportQueue?: boolean } = {}): Promise<void> {
  const finished = await finalizeBatchIfDone(batchId);
  if (!finished || opts.skipReportQueue) return;
  if (finished.status === 'COMPLETED' || finished.status === 'FAILED') {
    const queue = await getQueue('reports');
    await queue.add(
      'build',
      { kind: 'build', batchId },
      { jobId: `report-build-${batchId}-${finished.finishedAt?.getTime() ?? Date.now()}`, attempts: 3, backoff: { type: 'exponential', delay: 10_000 } },
    );
  }
}

export async function executeRun(runId: string, opts: ExecuteOptions = {}): Promise<ExecuteOutcome> {
  const log = (opts.log ?? createLogger('worker.run')).child({ runId });
  const run = await loadRun(runId);
  if (!run) return { kind: 'skipped', reason: 'run not found' };
  if (run.status !== 'QUEUED' && run.status !== 'RUNNING') return { kind: 'skipped', reason: `run is ${run.status}` };
  if (run.batch.status === 'CANCELED') return { kind: 'skipped', reason: 'batch canceled' };

  const claim = await claimRun(run);
  if (claim === 'busy') return { kind: 'delayed', reason: `${MAX_RUNS_PER_SITE} runs already in progress on this site` };
  if (claim === 'gone') return { kind: 'skipped', reason: 'run was canceled' };

  // Ownership can lapse between queuing and running (the 30-day re-check): never test a site
  // that is not verified right now.
  if (!run.site.verifiedAt) {
    await finishWithoutRunning(run, 'The site is no longer verified. Check ownership again, then retry the run.', 'Site not verified');
    await afterRunFinished(run.batchId, opts);
    return { kind: 'finished', status: 'ERROR', runId };
  }

  const llm = opts.llm ?? sharedProvider();
  if (llm.name === 'anthropic' && !(await llmStatus()).configured) {
    await finishWithoutRunning(run, NOT_CONFIGURED_REASON, 'AI provider not configured');
    await afterRunFinished(run.batchId, opts);
    return { kind: 'finished', status: 'ERROR', runId };
  }

  const credentials = await loadCredentials(run.siteId, run.organizationId);
  const config = buildRunConfig(run, credentials);
  const sink = new DbSink({ id: run.id, organizationId: run.organizationId }, log);
  log.info({ persona: run.persona.slug, journey: run.journey.name, site: config.site.baseUrl }, 'run started');

  // runAgent never throws: failures come back as an ERROR result (closing the browser context
  // first), and the video and trace files stay in the work folder until uploaded below.
  const result = await runAgent(config, { llm, sink, log: (message, data) => log.debug(data ?? {}, message) });

  const attempt = opts.attempt ?? 1;
  const maxAttempts = opts.maxAttempts ?? 1;
  if (result.status === 'ERROR' && result.infrastructureError && attempt < maxAttempts) {
    log.warn({ error: result.errorMessage }, 'infrastructure error; the queue will retry the run');
    await prisma.$transaction(async (tx) => {
      await tx.step.deleteMany({ where: { runId: run.id } });
      await tx.run.update({ where: { id: run.id }, data: { status: 'QUEUED', stepsCount: 0 } });
    });
    await rm(runWorkDir(run.id), { recursive: true, force: true }).catch(() => undefined);
    return { kind: 'retry', error: result.errorMessage ?? result.outcomeReason };
  }

  const media = await uploadMedia(run, result, log);
  await rm(runWorkDir(run.id), { recursive: true, force: true }).catch(() => undefined);

  const notConfigured = result.status === 'ERROR' && isNotConfiguredError({ message: result.errorMessage ?? '' });
  const neverRan = result.steps.length === 0 && (result.status === 'ERROR' || result.status === 'CANCELED');
  const current = await prisma.run.findUnique({ where: { id: run.id }, select: { status: true } });
  // A run canceled from the dashboard keeps its CANCELED status even if the engine finished first.
  const status = current?.status === 'CANCELED' ? 'CANCELED' : result.status;

  await prisma.$transaction(async (tx) => {
    await tx.run.update({
      where: { id: run.id },
      data: {
        status,
        outcomeReason: notConfigured ? NOT_CONFIGURED_REASON : result.outcomeReason,
        errorMessage: result.errorMessage,
        stepsCount: result.steps.length,
        durationMs: Math.round(result.durationMs),
        avgConfusion: result.avgConfusion,
        maxConfusion: result.maxConfusion,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        costUsd: result.costUsd,
        pagesVisited: result.pagesVisited.slice(0, 100),
        videoUrl: media.videoUrl,
        traceUrl: media.traceUrl,
        finishedAt: new Date(),
      },
    });
    if (neverRan) {
      await refundRuns(tx, run.organizationId, 1);
    } else {
      await tx.usageEvent.create({ data: { organizationId: run.organizationId, runId: run.id, kind: 'RUN', quantity: 1, costUsd: 0 } });
    }
    if (result.tokensIn + result.tokensOut > 0) {
      await tx.usageEvent.create({
        data: {
          organizationId: run.organizationId,
          runId: run.id,
          kind: 'LLM_TOKENS',
          quantity: result.tokensIn + result.tokensOut,
          costUsd: result.costUsd,
        },
      });
    }
  });

  if (status !== 'CANCELED' && result.findings.length) {
    const recorded = await recordRunFindings(run.id, result.findings);
    log.info({ created: recorded.created.length, regressed: recorded.regressed.length, merged: recorded.updated.length }, 'findings saved');
  }
  log.info({ status, steps: result.steps.length, costUsd: result.costUsd, reason: result.outcomeReason }, 'run finished');

  await afterRunFinished(run.batchId, opts);
  return { kind: 'finished', status, runId };
}
