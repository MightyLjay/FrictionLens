// Organizations and memberships (Phase 1).
import { nextPeriodStart } from '@fl/shared';
import { randomAlphanumeric, randomToken } from '@fl/shared/server';
import type { Organization, Role } from '../generated/prisma/client';
import { prisma } from '../index';
import { audit, type Db } from './common';

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || 'team';
}

async function uniqueSlug(db: Db, name: string): Promise<string> {
  const base = slugify(name);
  for (let i = 0; i < 20; i++) {
    const slug = i === 0 ? base : `${base}-${randomAlphanumeric(4).toLowerCase()}`;
    if (!(await db.organization.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${randomAlphanumeric(10).toLowerCase()}`;
}

/** Creates an organization on the Free plan with `ownerUserId` as its owner. */
export async function createOrganization(
  opts: { name: string; ownerUserId: string; makeDefault?: boolean },
  db: Db = prisma,
): Promise<Organization> {
  const now = new Date();
  const org = await db.organization.create({
    data: {
      name: opts.name.trim().slice(0, 80) || 'My team',
      slug: await uniqueSlug(db, opts.name),
      allowlistToken: `flt_${randomToken(24)}`,
      periodResetsAt: nextPeriodStart(now),
      memberships: { create: { userId: opts.ownerUserId, role: 'OWNER' } },
    },
  });
  if (opts.makeDefault !== false) {
    await db.user.update({ where: { id: opts.ownerUserId }, data: { defaultOrganizationId: org.id } });
  }
  await audit(db, {
    organizationId: org.id,
    userId: opts.ownerUserId,
    action: 'organization.created',
    targetType: 'Organization',
    targetId: org.id,
  });
  return org;
}

export interface MembershipInfo {
  organizationId: string;
  role: Role;
  organization: Organization;
}

/** The organization a user works in: their default if they still belong to it, else their first. */
export async function activeMembership(userId: string, preferredOrgId?: string | null): Promise<MembershipInfo | null> {
  const memberships = await prisma.membership.findMany({
    where: { userId },
    include: { organization: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!memberships.length) return null;
  const user = preferredOrgId ? null : await prisma.user.findUnique({ where: { id: userId }, select: { defaultOrganizationId: true } });
  const wanted = preferredOrgId ?? user?.defaultOrganizationId;
  const m = memberships.find((x) => x.organizationId === wanted) ?? memberships[0]!;
  return { organizationId: m.organizationId, role: m.role, organization: m.organization };
}
