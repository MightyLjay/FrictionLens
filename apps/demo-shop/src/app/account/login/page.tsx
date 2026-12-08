import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/forms';
import { readUser } from '@/lib/store';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage() {
  if (await readUser()) redirect('/account');
  return (
    <div className="container section narrow">
      <h1>Sign in</h1>
      <LoginForm />
      <p className="form-footer">
        New to Pinecrest? <a href="/account/signup">Create an account</a>
      </p>
    </div>
  );
}
