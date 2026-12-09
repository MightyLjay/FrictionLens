// Live-demo sandboxes (DEMO_MODE, see DEPLOY.md "Live demo"). Each "Try the live demo" click
// creates a throwaway visitor account and a database session for it; no email is sent. The
// visitor then goes through onboarding like anyone else, which creates their organization.
// The worker deletes visitors and their organizations once they are DEMO_SANDBOX_HOURS old.
import { DEMO_VISITOR_EMAIL_DOMAIN } from '@fl/shared';
import { randomToken } from '@fl/shared/server';
import type { User } from '../generated/prisma/client';
import { prisma } from '../index';
import type { Db } from './common';

export interface DemoVisitor {
  user: User;
  sessionToken: string;
  expires: Date;
}

/** A new visitor account with a signed-in session that lasts as long as the sandbox. */
export async function createDemoVisitor(sandboxHours: number, db: Db = prisma): Promise<DemoVisitor> {
  const user = await db.user.create({
    data: {
      email: `visitor-${randomToken(9).toLowerCase().replace(/[^a-z0-9]/g, '')}@${DEMO_VISITOR_EMAIL_DOMAIN}`,
      name: 'Visitor',
      emailVerified: new Date(),
    },
  });
  const expires = new Date(Date.now() + sandboxHours * 3600 * 1000);
  const sessionToken = randomToken(32);
  await db.session.create({ data: { sessionToken, userId: user.id, expires } });
  return { user, sessionToken, expires };
}

export interface DeletedDemoSandboxes {
  users: number;
  organizationIds: string[];
}

/**
 * Deletes visitor accounts created before `cutoff`, and every organization whose members are
 * all such visitors. Returns the deleted organization IDs so the caller can remove their media.
 */
export async function deleteExpiredDemoVisitors(cutoff: Date, db: Db = prisma): Promise<DeletedDemoSandboxes> {
  const users = await db.user.findMany({
    where: { email: { endsWith: `@${DEMO_VISITOR_EMAIL_DOMAIN}` }, createdAt: { lt: cutoff } },
    select: { id: true, memberships: { select: { organizationId: true } } },
  });
  if (!users.length) return { users: 0, organizationIds: [] };
  const userIds = users.map((u) => u.id);
  const orgIds = [...new Set(users.flatMap((u) => u.memberships.map((m) => m.organizationId)))];
  const shared = await db.membership.findMany({
    where: { organizationId: { in: orgIds }, userId: { notIn: userIds } },
    select: { organizationId: true },
  });
  const keep = new Set(shared.map((m) => m.organizationId));
  const doomed = orgIds.filter((id) => !keep.has(id));
  for (const id of doomed) {
    // Runs go first: they block deleting the journeys and personas they used.
    await db.run.deleteMany({ where: { organizationId: id } });
    await db.organization.delete({ where: { id } });
  }
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  return { users: userIds.length, organizationIds: doomed };
}
