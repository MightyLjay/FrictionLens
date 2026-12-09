// Who is signed in, and which organization they are working in. Every dashboard page and
// server action starts here; the TenantContext it returns scopes every query.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { prisma, requireRole, type Organization, type Role, type TenantContext, type User } from '@fl/db';
import { activeMembership } from '@fl/db/services';
import { isDemoVisitorEmail } from '@fl/shared';
import { auth } from '@/auth';

export const ORG_COOKIE = 'fl-org';

export interface Tenant {
  user: User;
  org: Organization;
  role: Role;
  ctx: TenantContext;
}

export const getSessionUser = cache(async (): Promise<User | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  return prisma.user.findUnique({ where: { id } });
});

/** How the signed-in account is shown in headers; live-demo visitors have a made-up address. */
export function accountLabel(user: Pick<User, 'email'>): string {
  return isDemoVisitorEmail(user.email) ? 'Demo visitor' : (user.email ?? '');
}

export async function requireUser(callbackPath?: string): Promise<User> {
  const user = await getSessionUser();
  if (!user) redirect(callbackPath ? `/login?callbackUrl=${encodeURIComponent(callbackPath)}` : '/login');
  return user;
}

export const getTenant = cache(async (): Promise<Tenant | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const preferred = (await cookies()).get(ORG_COOKIE)?.value ?? user.defaultOrganizationId;
  const membership = await activeMembership(user.id, preferred);
  if (!membership) return null;
  return {
    user,
    org: membership.organization,
    role: membership.role,
    ctx: { organizationId: membership.organizationId, userId: user.id, role: membership.role },
  };
});

/** The signed-in user's current organization; sends them to sign in or onboarding otherwise. */
export async function requireTenant(minimumRole?: Role): Promise<Tenant> {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const tenant = await getTenant();
  if (!tenant) redirect('/onboarding');
  if (minimumRole) requireRole(tenant.ctx, minimumRole);
  return tenant;
}
