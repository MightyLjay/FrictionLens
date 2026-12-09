// Section 7: screenshots, video and traces are deleted after 90 days (30 on Free).
import { prisma } from '@fl/db';
import { storage, storageKeys } from '@fl/shared/server';
import { describe, expect, it } from 'vitest';
import { addStep, createFinishedRuns, createTenant, hasTestDb, type Tenant } from '../../../packages/db/test/fixtures';
import { applyRetention } from '../src/maintenance';

const DAY = 24 * 3600 * 1000;

async function runWithMedia(t: Tenant, ageDays: number, now: Date) {
  const { runs } = await createFinishedRuns(t, ['jordan'], { finishedAt: new Date(now.getTime() - ageDays * DAY) });
  const run = runs[0]!;
  const shot = storageKeys.stepScreenshot(t.org.id, run.id, 0);
  const video = storageKeys.video(t.org.id, run.id);
  const trace = storageKeys.trace(t.org.id, run.id);
  await storage().put(shot, Buffer.from('jpeg'), 'image/jpeg');
  await storage().put(video, Buffer.from('webm'), 'video/webm');
  await storage().put(trace, Buffer.from('zip'), 'application/zip');
  await prisma.run.update({ where: { id: run.id }, data: { videoUrl: video, traceUrl: trace } });
  await addStep(run, 0, shot);
  return { run, keys: [shot, video, trace] };
}

async function exists(key: string): Promise<boolean> {
  const p = storage().localPath(key);
  if (!p) throw new Error('tests use STORAGE_DRIVER=local');
  const { stat } = await import('node:fs/promises');
  return stat(p).then(
    () => true,
    () => false,
  );
}

describe.skipIf(!hasTestDb())('media retention', () => {
  it('deletes media after 30 days on Free and 90 days on paid plans, and keeps newer media', async () => {
    const now = new Date();
    const free = await createTenant();
    const paid = await createTenant({ plan: 'GROWTH' });
    const freeOld = await runWithMedia(free, 31, now);
    const freeNew = await runWithMedia(free, 29, now);
    const paidMid = await runWithMedia(paid, 45, now);
    const paidOld = await runWithMedia(paid, 91, now);

    const cleaned = await applyRetention(now);
    expect(cleaned).toBeGreaterThanOrEqual(2);

    for (const gone of [freeOld, paidOld]) {
      for (const key of gone.keys) expect(await exists(key), key).toBe(false);
      expect(await prisma.run.findUniqueOrThrow({ where: { id: gone.run.id } })).toMatchObject({ videoUrl: null, traceUrl: null });
      expect((await prisma.step.findFirstOrThrow({ where: { runId: gone.run.id } })).screenshotUrl).toBeNull();
    }
    for (const kept of [freeNew, paidMid]) {
      for (const key of kept.keys) expect(await exists(key), key).toBe(true);
      expect((await prisma.run.findUniqueOrThrow({ where: { id: kept.run.id } })).videoUrl).not.toBeNull();
    }

    // Run data (steps, findings, outcome) stays; only media goes. A second pass has nothing to do for these runs.
    expect(await prisma.step.count({ where: { runId: freeOld.run.id } })).toBe(1);
    await applyRetention(now);
    for (const key of freeNew.keys) expect(await exists(key)).toBe(true);
  });
});
