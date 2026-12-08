// Runs a batch's runs in this process with limited concurrency (no queue), for the CLIs.
import type { LlmProvider } from '@fl/agent';
import { prisma, type RunStatus } from '@fl/db';
import { executeRun } from '../runs/execute';

export interface InlineRunResult {
  runId: string;
  status: RunStatus;
  outcomeReason: string | null;
}

const BUSY_WAIT_MS = 5_000;

export async function executeRunsInline(
  runIds: string[],
  opts: { llm?: LlmProvider; concurrency: number; onFinished?: (result: InlineRunResult, done: number, total: number) => void },
): Promise<InlineRunResult[]> {
  const pending = [...runIds];
  const results: InlineRunResult[] = [];

  async function lane(): Promise<void> {
    for (let runId = pending.shift(); runId; runId = pending.shift()) {
      for (;;) {
        const outcome = await executeRun(runId, { llm: opts.llm, skipReportQueue: true });
        if (outcome.kind === 'delayed') {
          // The site already has 3 runs in progress (possibly from a worker): wait for a slot.
          await new Promise((r) => setTimeout(r, BUSY_WAIT_MS));
          continue;
        }
        break;
      }
      const run = await prisma.run.findUniqueOrThrow({ where: { id: runId }, select: { status: true, outcomeReason: true } });
      const result = { runId, status: run.status, outcomeReason: run.outcomeReason };
      results.push(result);
      opts.onFinished?.(result, results.length, runIds.length);
    }
  }

  const lanes = Math.max(1, Math.min(opts.concurrency, 3, runIds.length));
  await Promise.all(Array.from({ length: lanes }, () => lane()));
  return results;
}
