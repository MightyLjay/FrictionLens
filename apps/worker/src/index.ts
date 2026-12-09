// The FrictionLens worker: BullMQ consumers for runs, reports, webhooks, schedules,
// maintenance and browser checks, plus /health and a heartbeat. The web app never runs a
// browser; everything that needs one happens here.
import * as Sentry from '@sentry/node';
import { DelayedError, type Job } from 'bullmq';
import { closeBrowser } from '@fl/agent';
import { prisma } from '@fl/db';
import { syncAllScheduleTimers } from '@fl/db/services';
import { closeQueues, createLogger, createWorker, env, getQueue, sentryConfigured } from '@fl/shared/server';
import { checkCriteriaOnUrl } from './criteria';
import { beat, jobFinished, jobStarted, removeHeartbeat, startHealthServer, workerId } from './health';
import { registerMaintenanceJobs, runMaintenance } from './maintenance';
import { notifyBatchReported } from './notify';
import { buildReportForBatch } from './reports/build';
import { renderReportPdf } from './reports/pdf';
import { executeRun } from './runs/execute';
import { runSchedule } from './schedules';
import { deliverWebhook } from './webhooks';

const log = createLogger('worker', { workerId });
const HEARTBEAT_MS = 30_000;

if (sentryConfigured()) {
  Sentry.init({ dsn: env().SENTRY_DSN, environment: env().SENTRY_ENVIRONMENT ?? env().NODE_ENV, tracesSampleRate: 0 });
}

function track<T>(fn: () => Promise<T>): Promise<T> {
  jobStarted();
  return fn().finally(jobFinished);
}

function reportFailure(queue: string, job: Job | undefined, err: Error) {
  if (err instanceof DelayedError) return;
  log.error({ queue, jobId: job?.id, attempt: job?.attemptsMade, err: err.message }, 'job failed');
  if (sentryConfigured()) Sentry.captureException(err, { tags: { queue }, extra: { jobId: job?.id, data: job?.data } });
}

async function main(): Promise<void> {
  const e = env();
  const health = startHealthServer(e.WORKER_PORT);
  await beat().catch((err) => log.warn({ err: (err as Error).message }, 'first heartbeat failed'));
  const heartbeat = setInterval(() => {
    beat().catch((err) => log.warn({ err: (err as Error).message }, 'heartbeat failed'));
  }, HEARTBEAT_MS);

  const runs = await createWorker(
    'runs',
    (job, token) =>
      track(async () => {
        const outcome = await executeRun(job.data.runId, {
          attempt: job.attemptsMade + 1,
          maxAttempts: job.opts.attempts ?? 1,
        });
        if (outcome.kind === 'delayed') {
          // Another 3 runs are in progress on this site: try again shortly without using an attempt.
          await job.moveToDelayed(Date.now() + 10_000, token);
          throw new DelayedError();
        }
        if (outcome.kind === 'retry') throw new Error(outcome.error);
        return outcome;
      }),
    { concurrency: Math.max(1, e.WORKER_CONCURRENCY), lockDuration: 120_000, maxStalledCount: 1 },
  );

  const reports = await createWorker(
    'reports',
    (job) =>
      track(async () => {
        if (job.data.kind === 'build') {
          const report = await buildReportForBatch(job.data.batchId);
          await (await getQueue('reports')).add('pdf', { kind: 'pdf', reportId: report.id }, { jobId: `report-pdf-${report.id}-${Date.now()}`, attempts: 3, backoff: { type: 'exponential', delay: 30_000 } });
          await notifyBatchReported(report.id);
          return { reportId: report.id };
        }
        return { pdf: await renderReportPdf(job.data.reportId) };
      }),
    { concurrency: 2, lockDuration: 120_000 },
  );

  const webhooks = await createWorker(
    'webhooks',
    (job) => track(() => deliverWebhook(job.data.deliveryId, job.attemptsMade + 1, job.attemptsMade + 1 >= (job.opts.attempts ?? 1))),
    { concurrency: 5 },
  );

  const schedules = await createWorker('schedules', (job) => track(() => runSchedule(job.data.scheduleId)), { concurrency: 2 });
  const maintenance = await createWorker('maintenance', (job) => track(() => runMaintenance(job.data.task)), { concurrency: 1, lockDuration: 600_000 });
  const browserChecks = await createWorker('browser', (job) => track(() => checkCriteriaOnUrl(job.data)), { concurrency: 2, lockDuration: 90_000 });

  for (const [name, w] of Object.entries({ runs, reports, webhooks, schedules, maintenance, browser: browserChecks })) {
    w.on('failed', (job, err) => reportFailure(name, job, err));
    w.on('error', (err) => log.error({ queue: name, err: err.message }, 'worker error'));
  }

  await registerMaintenanceJobs().catch((err) => log.warn({ err: (err as Error).message }, 'could not register maintenance jobs'));
  await syncAllScheduleTimers()
    .then((r) => log.info(r, 'schedules synced'))
    .catch((err) => log.warn({ err: (err as Error).message }, 'could not sync schedules'));

  log.info({ concurrency: e.WORKER_CONCURRENCY, queue: e.QUEUE_BACKEND }, 'worker ready');

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ signal }, 'shutting down; waiting for active jobs');
    clearInterval(heartbeat);
    health.close();
    await closeQueues();
    await closeBrowser();
    await removeHeartbeat();
    await prisma.$disconnect();
    if (sentryConfigured()) await Sentry.close(2000);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch(async (err) => {
  log.fatal({ err: (err as Error).message }, 'worker failed to start');
  if (sentryConfigured()) {
    Sentry.captureException(err);
    await Sentry.close(2000);
  }
  process.exit(1);
});
