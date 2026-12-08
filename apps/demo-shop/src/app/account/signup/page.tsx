import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignupForm } from '@/components/forms';
import { PASSWORD_RULES } from '@/lib/accounts';
import { flawOn } from '@/lib/flags';
import { readUser } from '@/lib/store';

export const metadata: Metadata = { title: 'Create an account' };

export default async function SignupPage() {
  if (await readUser()) redirect('/account');
  // Flaw 4: the password rules are hidden until a submit fails.
  const rulesUpFront = !flawOn('passwordRules');
  return (
    <div className="container section narrow">
      <h1>Create an account</h1>
      <p className="muted">Save your shipping details and track your orders.</p>
      <SignupForm rules={PASSWORD_RULES} rulesUpFront={rulesUpFront} />
      <p className="form-footer">
        Already have an account? <a href="/account/login">Sign in</a>
      </p>
    </div>
  );
}
