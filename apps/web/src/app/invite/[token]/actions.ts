'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { acceptInvitation } from '@fl/db/services';
import { signOut } from '@/auth';
import { limitExceeded, TOO_MANY } from '@/lib/rate-limit';
import { actionError, type ActionState } from '@/lib/actions';
import { ORG_COOKIE, requireUser } from '@/lib/session';

function invitePath(token: string): string {
  return `/invite/${encodeURIComponent(token)}`;
}

export async function acceptInvitationAction(token: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const user = await requireUser(invitePath(token));
  const limited = await limitExceeded([{ key: `invite-accept:${user.id}`, limit: 10, windowSeconds: 600 }], TOO_MANY);
  if (limited) return { error: limited };
  try {
    const { organizationId } = await acceptInvitation(user, token);
    (await cookies()).set(ORG_COOKIE, organizationId, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 365 * 24 * 3600 });
  } catch (err) {
    return actionError(err);
  }
  redirect('/app');
}

/** Signs out, then brings the person back to the invitation to sign in with the invited address. */
export async function switchAccountAction(token: string, _formData: FormData): Promise<void> {
  await signOut({ redirectTo: `/login?callbackUrl=${encodeURIComponent(invitePath(token))}` });
}
