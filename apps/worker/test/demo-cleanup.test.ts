// Live demo (DEMO_MODE): visitor sandboxes are deleted with their media after DEMO_SANDBOX_HOURS.
import { prisma } from '@fl/db';
import { createDemoVisitor } from '@fl/db/services';
import { storage, storageKeys } from '@fl/shared/server';
import { describe, expect, it } from 'vitest';
import { addStep, createFinishedRuns, createTenant, hasTestDb } from '../../../packages/db/test/fixtures';
import { cleanUpDemoSandboxes } from '../src/maintenance';

const HOUR = 3600 * 1000;

/** A visitor who owns an organization with finished runs and a stored screenshot. */
async function visitorSandbox(ageHours: number) {
  const visitor = await createDemoVisitor(24);
  await prisma.user.update({ where: { id: visitor.user.id }, data: { createdAt: new Date(Date.now() - ageHours * HOUR) } });
  const tenant = await createTenant();
  await prisma.membership.updateMany({ where: { organizationId: tenant.org.id }, data: { userId: visitor.user.id } });
  const { runs } = await createFinishedRuns(tenant, ['jordan', 'priya']);
  const shot = storageKeys.stepScreenshot(tenant.org.id, runs[0]!.id, 0);
  await storage().put(shot, Buffer.from('jpeg'), 'image/jpeg');
  await addStep(runs[0]!, 0, shot);
  return { visitor, tenant, shot };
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

describe.skipIf(!hasTestDb())('demo sandbox cleanup', () => {
  it('deletes expired visitors, their organizations, runs and media, and keeps everything else', async () => {
    const expired = await visitorSandbox(25);
    const fresh = await visitorSandbox(1);
    const shared = await visitorSandbox(30);
    const colleague = await prisma.user.create({ data: { email: `colleague-${shared.tenant.org.id}@example.test` } });
    await prisma.membership.create({ data: { organizationId: shared.tenant.org.id, userId: colleague.id, role: 'ADMIN' } });
    const customer = await createTenant();
    await prisma.user.update({ where: { id: customer.user.id }, data: { createdAt: new Date(Date.now() - 400 * HOUR) } });

    const result = await cleanUpDemoSandboxes();
    expect(result.organizations).toBeGreaterThanOrEqual(1);

    expect(await prisma.user.findUnique({ where: { id: expired.visitor.user.id } })).toBeNull();
    expect(await prisma.session.findUnique({ where: { sessionToken: expired.visitor.sessionToken } })).toBeNull();
    expect(await prisma.organization.findUnique({ where: { id: expired.tenant.org.id } })).toBeNull();
    expect(await prisma.run.count({ where: { organizationId: expired.tenant.org.id } })).toBe(0);
    expect(await exists(expired.shot)).toBe(false);

    // Not expired yet.
    expect(await prisma.organization.findUnique({ where: { id: fresh.tenant.org.id } })).not.toBeNull();
    expect(await exists(fresh.shot)).toBe(true);
    // The visitor goes, but an organization with another member stays.
    expect(await prisma.user.findUnique({ where: { id: shared.visitor.user.id } })).toBeNull();
    expect(await prisma.organization.findUnique({ where: { id: shared.tenant.org.id } })).not.toBeNull();
    expect(await prisma.run.count({ where: { organizationId: shared.tenant.org.id } })).toBe(2);
    // Ordinary accounts are never touched, however old.
    expect(await prisma.organization.findUnique({ where: { id: customer.org.id } })).not.toBeNull();
    expect(await prisma.user.findUnique({ where: { id: customer.user.id } })).not.toBeNull();
  });
});
