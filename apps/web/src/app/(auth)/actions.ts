'use server';

import { z } from 'zod';
import { signIn, signOut } from '@/auth';
import { safeRedirect, type ActionState } from '@/lib/actions';
import { clientIp, rateLimit } from '@/lib/rate-limit';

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
