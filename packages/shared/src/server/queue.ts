// BullMQ queues. QUEUE_BACKEND=redis (default, as in the spec) or QUEUE_BACKEND=postgres,
// which runs the same queues on the app database (BullMQ 6's PostgreSQL backend) for
// hosts without Redis.
import {
  createPostgresBackend,
  runMigrations,
  withBackend,
  Queue,
  Worker,
  type JobsOptions,
  type Processor,
  type WorkerOptions,
} from 'bullmq';
import { Redis } from 'ioredis';
import pg from 'pg';
import type { SuccessCriteria } from '../criteria';
import type { WebhookEvent } from '../enums';
import { env } from './env';

export const QUEUE_SCHEMA = 'bullmq';

export const QUEUE_NAMES = {
  runs: 'fl-runs',
  batches: 'fl-batches',
  reports: 'fl-reports',
  webhooks: 'fl-webhooks',
  schedules: 'fl-schedules',
  maintenance: 'fl-maintenance',
  browser: 'fl-browser',
} as const;
export type QueueKey = keyof typeof QUEUE_NAMES;

export interface RunJobData {
  runId: string;
}
export interface BatchJobData {
  batchId: string;
}
export type ReportJobData = { kind: 'build'; batchId: string } | { kind: 'pdf'; reportId: string };
export interface WebhookJobData {
  deliveryId: string;
}
export interface ScheduleJobData {
  scheduleId: string;
}
export interface MaintenanceJobData {
  task: 'retention' | 'reverify-sites' | 'reset-usage' | 'stale-runs';
}
export interface CriteriaCheckJobData {
  kind: 'criteria-check';
  organizationId: string;
  siteId: string;
  url: string;
  successCriteria: SuccessCriteria;
}
export interface CriteriaCheckResult {
  matched: boolean;
  matchedRule: number | null;
  results: { type: string; value: string; matched: boolean; detail?: string }[];
  finalUrl: string;
  error?: string;
}

export interface JobDataMap {
  runs: RunJobData;
  batches: BatchJobData;
  reports: ReportJobData;
  webhooks: WebhookJobData;
  schedules: ScheduleJobData;
  maintenance: MaintenanceJobData;
  browser: CriteriaCheckJobData;
}

export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  removeOnComplete: { age: 7 * 24 * 3600, count: 5000 },
  removeOnFail: { age: 30 * 24 * 3600 },
};

type AnyQueue = Queue;

let pgPool: pg.Pool | null = null;
let redisProducer: Redis | null = null;
let redisWorkerConn: Redis | null = null;
let ready: Promise<void> | null = null;
const queues = new Map<QueueKey, AnyQueue>();
const workers: Worker[] = [];

function sharedPgPool(): pg.Pool {
  if (!pgPool) {
    pgPool = new pg.Pool({
      connectionString: env().DATABASE_URL,
      max: Number(process.env.QUEUE_PG_POOL_SIZE || 16),
      options: `-c search_path=${QUEUE_SCHEMA}`,
      keepAlive: true,
    });
    pgPool.on('error', () => {
      // Idle client errors are surfaced by BullMQ when it next uses the pool.
    });
  }
  return pgPool;
}

/** Creates the BullMQ schema when the Postgres backend is used. Safe to call repeatedly. */
export function ensureQueueBackend(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      if (env().QUEUE_BACKEND !== 'postgres') return;
      const client = new pg.Client({ connectionString: env().DATABASE_URL });
      await client.connect();
      try {
        await runMigrations(client, QUEUE_SCHEMA);
      } finally {
        await client.end();
      }
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

function redisConnection(forWorker: boolean): Redis {
  if (forWorker) {
    redisWorkerConn ??= new Redis(env().REDIS_URL, { maxRetriesPerRequest: null });
    return redisWorkerConn;
  }
  redisProducer ??= new Redis(env().REDIS_URL, { maxRetriesPerRequest: 3, enableOfflineQueue: true });
  return redisProducer;
}

/** The queue for `key`, created on first use. */
export async function getQueue<K extends QueueKey>(key: K): Promise<Queue<JobDataMap[K]>> {
  await ensureQueueBackend();
  let q = queues.get(key);
  if (!q) {
    const name = QUEUE_NAMES[key];
    if (env().QUEUE_BACKEND === 'postgres') {
      const classes = withBackend(createPostgresBackend);
      q = new classes.Queue(name, { connection: sharedPgPool(), defaultJobOptions: DEFAULT_JOB_OPTIONS }) as unknown as AnyQueue;
    } else {
      q = new Queue(name, { connection: redisConnection(false), defaultJobOptions: DEFAULT_JOB_OPTIONS });
    }
    queues.set(key, q);
  }
  return q as unknown as Queue<JobDataMap[K]>;
}

export async function createWorker<K extends QueueKey>(
  key: K,
  processor: Processor<JobDataMap[K]>,
  opts: Omit<WorkerOptions, 'connection'> = {},
): Promise<Worker<JobDataMap[K]>> {
  await ensureQueueBackend();
  const name = QUEUE_NAMES[key];
  let worker: Worker<JobDataMap[K]>;
  if (env().QUEUE_BACKEND === 'postgres') {
    const classes = withBackend(createPostgresBackend);
    worker = new classes.Worker<JobDataMap[K]>(name, processor as never, {
      ...opts,
      connection: sharedPgPool(),
    }) as unknown as Worker<JobDataMap[K]>;
  } else {
    worker = new Worker<JobDataMap[K]>(name, processor, { ...opts, connection: redisConnection(true) });
  }
  workers.push(worker as unknown as Worker);
  return worker;
}

/** Closes every queue, worker and connection opened by this module. */
export async function closeQueues(): Promise<void> {
  await Promise.allSettled(workers.splice(0).map((w) => w.close()));
  await Promise.allSettled([...queues.values()].map((q) => q.close()));
  queues.clear();
  if (redisProducer) await redisProducer.quit().catch(() => undefined);
  if (redisWorkerConn) await redisWorkerConn.quit().catch(() => undefined);
  redisProducer = null;
  redisWorkerConn = null;
  if (pgPool) await pgPool.end().catch(() => undefined);
  pgPool = null;
  ready = null;
}

/** True when the queue backend answers. */
export async function queueHealthy(): Promise<boolean> {
  try {
    if (env().QUEUE_BACKEND === 'postgres') {
      await sharedPgPool().query('select 1');
    } else {
      await redisConnection(false).ping();
    }
    return true;
  } catch {
    return false;
  }
}
