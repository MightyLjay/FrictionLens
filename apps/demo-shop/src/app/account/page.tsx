import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { logOut } from '@/lib/actions';
import { readUser } from '@/lib/store';

export const metadata: Metadata = { title: 'Your account' };

export default async function AccountPage() {
  const user = await readUser();
  if (!user) redirect('/account/login');
  return (
    <div className="container section narrow">
      <h1>Your account</h1>
      <p>
        Hi {user.firstName}, you’re signed in as <strong>{user.email}</strong>.
      </p>
      <section className="panel" aria-labelledby="orders-title">
        <h2 id="orders-title">Orders</h2>
        <p className="muted">You haven’t placed any orders yet.</p>
        <a href="/">Start shopping</a>
      </section>
      <form action={logOut}>
        <button type="submit" className="btn btn-secondary">
          Sign out
        </button>
      </form>
    </div>
  );
}
