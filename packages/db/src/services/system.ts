// What the dashboard needs to know about the workers: is one running, and can it reach the AI provider?
import { prisma } from '../index';

/** A worker that has not reported in this long is treated as stopped. */
export const HEARTBEAT_STALE_MS = 2 * 60_000;

export interface WorkerStatus {
  /** At least one worker reported in recently. */
  online: boolean;
  /** A recent worker can reach the AI provider (null when no worker is online). */
  llmConfigured: boolean | null;
  llmProvider: string | null;
  browserReady: boolean | null;
  lastSeenAt: Date | null;
}

export async function workerStatus(now = new Date()): Promise<WorkerStatus> {
  const beats = await prisma.workerHeartbeat.findMany({ orderBy: { lastSeenAt: 'desc' }, take: 20 });
  const fresh = beats.filter((b) => now.getTime() - b.lastSeenAt.getTime() < HEARTBEAT_STALE_MS);
  if (!fresh.length) {
    return { online: false, llmConfigured: null, llmProvider: null, browserReady: null, lastSeenAt: beats[0]?.lastSeenAt ?? null };
  }
  return {
    online: true,
    llmConfigured: fresh.some((b) => b.llmConfigured),
    llmProvider: fresh[0]!.llmProvider,
    browserReady: fresh.some((b) => b.browserReady),
    lastSeenAt: fresh[0]!.lastSeenAt,
  };
}
