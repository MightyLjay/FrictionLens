import { CircleCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { readUser } from '@/lib/store';

export const metadata: Metadata = { title: 'Welcome' };

export default async function WelcomePage() {
  const user = await readUser();
  if (!user) redirect('/account/signup');
  return (
    <div className="container section narrow">
      <p className="success-mark">
        <CircleCheck aria-hidden="true" />
      </p>
      <h1>Welcome to Pinecrest, {user.firstName}!</h1>
      <p>Your account has been created. You’re signed in as {user.email}, so your details are filled in at checkout.</p>
      <p>
        <a className="btn btn-primary" href="/">
          Start shopping
        </a>
      </p>
    </div>
  );
}
