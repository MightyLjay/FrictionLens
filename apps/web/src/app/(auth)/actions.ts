'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createDemoVisitor } from '@fl/db/services';
import { demoMode, env } from '@fl/shared/server';
import { SESSION_COOKIE, signIn, signOut } from '@/auth';
import { safeRedirect, type ActionState } from '@/lib/actions';
import { clientIp, limitExceeded, rateLimit } from '@/lib/rate-limit';

const EmailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.');

export async function requestMagicLink(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = EmailSchema.safeParse(formData.get('email'));
  if (!parsed.success) {
    return { error: 'Enter a valid email address.', fieldErrors: { email: ['Enter a valid email address.'] } };
  }
  const ip = await clientIp();
  const [byEmail, byIp] = await Promise.all([
    rateLimit(`signin:email:${parsed.data}`, 5, 15 * 60),
    rateLimit(`signin:ip:${ip}`, 30, 60 * 60),
  ]);
  if (!byEmail.ok || !byIp.ok) {
    return { error: 'Too many sign-in links were requested. Wait a few minutes and try again.' };
  }
  // Throws a redirect to /login/check-email on success.
  await signIn('email', { email: parsed.data, redirectTo: safeRedirect(formData.get('callbackUrl')) });
  return null;
}

export async function signInWithGoogle(formData: FormData): Promise<void> {
  await signIn('google', { redirectTo: safeRedirect(formData.get('callbackUrl')) });
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: '/' });
}

/**
 * Live demo only (DEMO_MODE): signs the visitor in to a new throwaway account and sends them to
 * onboarding, where the demo shop is the only site they can add. Limited per network and overall.
 */
export async function startDemoAction(_formData: FormData): Promise<void> {
  if (!demoMode()) redirect('/login');
  const ip = await clientIp();
  const blocked = await limitExceeded(
    [
      { key: `demo:ip:${ip}`, limit: 5, windowSeconds: 3600 },
      { key: 'demo:all', limit: 200, windowSeconds: 3600 },
    ],
    'DemoBusy',
  );
  if (blocked) redirect('/login?error=DemoBusy');
  const { sessionToken, expires } = await createDemoVisitor(env().DEMO_SANDBOX_HOURS);
  (await cookies()).set(SESSION_COOKIE.name, sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: SESSION_COOKIE.secure,
    expires,
  });
  redirect('/onboarding');
}
