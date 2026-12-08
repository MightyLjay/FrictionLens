// Writes each step to the database as it happens, so the replay viewer can follow a run live.
import type { EngineSink, StepRecord } from '@fl/agent';
import { jsonValue, prisma } from '@fl/db';
import { storage, storageKeys, type Logger } from '@fl/shared/server';

export class DbSink implements EngineSink {
  constructor(
    private readonly run: { id: string; organizationId: string },
    private readonly log: Logger,
  ) {}

  async runStarted(info: { startedAt: Date }): Promise<void> {
    await prisma.run.update({ where: { id: this.run.id }, data: { startedAt: info.startedAt } });
  }

  async stepRecorded(step: StepRecord, screenshotJpeg: Buffer): Promise<void> {
    let screenshotUrl: string | null = null;
    if (screenshotJpeg.length) {
      const key = storageKeys.stepScreenshot(this.run.organizationId, this.run.id, step.index);
      try {
        await storage().put(key, screenshotJpeg, 'image/jpeg');
        screenshotUrl = key;
      } catch (err) {
        this.log.warn({ err: (err as Error).message, step: step.index }, 'screenshot upload failed');
      }
    }
    const data = {
      url: step.url,
      pageTitle: step.pageTitle || null,
      screenshotUrl,
      observation: step.observation,
      thought: step.thought,
      feeling: step.feeling,
      confusion: step.confusion,
      action: jsonValue({ ...step.action, system: step.system }),
      actionResult: step.actionResult,
      actionError: step.actionError,
      consoleErrors: jsonValue(step.consoleErrors),
      failedRequests: jsonValue(step.failedRequests),
      timingsMs: jsonValue(step.timingsMs),
      targetBox: step.targetBox ? jsonValue(step.targetBox) : undefined,
      targetLabel: step.targetLabel,
      viewport: jsonValue(step.viewport),
      tokensIn: step.tokensIn,
      tokensOut: step.tokensOut,
      costUsd: step.costUsd,
    };
    await prisma.step.upsert({
      where: { runId_index: { runId: this.run.id, index: step.index } },
      create: { ...data, organizationId: this.run.organizationId, runId: this.run.id, index: step.index },
      update: data,
    });
    await prisma.run.update({
      where: { id: this.run.id },
      data: {
        stepsCount: { increment: 1 },
        tokensIn: { increment: step.tokensIn },
        tokensOut: { increment: step.tokensOut },
        costUsd: { increment: step.costUsd },
      },
    });
  }

  async isCanceled(): Promise<boolean> {
    const row = await prisma.run.findUnique({ where: { id: this.run.id }, select: { status: true } });
    return !row || row.status === 'CANCELED';
  }
}
