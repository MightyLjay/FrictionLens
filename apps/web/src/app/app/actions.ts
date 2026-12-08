'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from '@fl/db';
import { ORG_COOKIE, requireUser } from '@/lib/session';

export async function switchOrganization(formData: FormData): Promise<void> {
  const user = await requireUser();
  const organizationId = String(formData.get('organizationId') ?? '');
  const membership = await prisma.membership.findUnique({ where: { userId_organizationId: { userId: user.id, organizationId } } });
  if (membership) {
    (await cookies()).set(ORG_COOKIE, organizationId, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 365 * 24 * 3600 });
    await prisma.user.update({ where: { id: user.id }, data: { defaultOrganizationId: organizationId } });
  }
  redirect('/app');
}
