// GET /health on WORKER_PORT, and a heartbeat row the dashboard reads to show whether a
// worker is online and whether the AI provider is configured.
import http from 'node:http';
import os from 'node:os';
import { browserAvailable, llmStatus } from '@fl/agent';
import { prisma } from '@fl/db';
import { createLogger, queueHealthy } from '@fl/shared/server';

const log = createLogger('worker.health');
export const WORKER_VERSION = '0.1.0';
export const workerId = `${os.hostname()}-${process.pid}`;
const startedAt = new Date();

export interface WorkerHealth {
  ok: boolean;
  version: string;
  workerId: string;
  uptimeSeconds: number;
  database: boolean;
  queue: boolean;
  browser: boolean;
  llm: { provider: string; configured: boolean; models: Record<string, string> };
  activeJobs: number;
}

let browserReady = false;
let activeJobs = 0;

export function jobStarted(): void {
  activeJobs++;
}
export function jobFinished(): void {
  activeJobs = Math.max(0, activeJobs - 1);
}

async function databaseHealthy(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function collectHealth(): Promise<WorkerHealth> {
  const [database, queue, llm] = await Promise.all([databaseHealthy(), queueHealthy(), llmStatus()]);
  return {
    ok: database && queue,
    version: WORKER_VERSION,
    workerId,
    uptimeSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
    database,
    queue,
    browser: browserReady,
    llm: { provider: llm.provider, configured: llm.configured, models: { agent: llm.models.agent, fast: llm.models.fast, report: llm.models.report } },
    activeJobs,
  };
}

export function startHealthServer(port: number): http.Server {
  const server = http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (req.method === 'GET' && (path === '/health' || path === '/health/')) {
      collectHealth()
        .then((health) => {
          res.writeHead(health.ok ? 200 : 503, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          res.end(JSON.stringify(health));
        })
        .catch((err) => {
          res.writeHead(500, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: (err as Error).message }));
        });
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });
  server.on('error', (err) => log.error({ err: err.message, port }, 'health server error'));
  server.listen(port, () => log.info({ port }, 'health endpoint listening on /health'));
  return server;
}

export async function beat(): Promise<void> {
  browserReady = await browserAvailable();
  const llm = await llmStatus();
  const now = new Date();
  await prisma.workerHeartbeat.upsert({
    where: { id: workerId },
    create: {
      id: workerId,
      hostname: os.hostname(),
      version: WORKER_VERSION,
      llmProvider: llm.provider,
      llmConfigured: llm.configured,
      browserReady,
      startedAt,
      lastSeenAt: now,
    },
    update: { llmProvider: llm.provider, llmConfigured: llm.configured, browserReady, lastSeenAt: now },
  });
}

export async function removeHeartbeat(): Promise<void> {
  await prisma.workerHeartbeat.delete({ where: { id: workerId } }).catch(() => undefined);
}
