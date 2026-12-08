import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { flawOn } from '@/lib/flags';
import { RETURN_POLICY } from '@/lib/policies';

export const metadata: Metadata = { title: 'Returns and refunds' };

export default function ReturnsPage() {
  // Flaw 8: the policy only exists as section 7 of the terms.
  if (flawOn('hiddenReturns')) notFound();
  return (
    <div className="container section narrow prose">
      <h1>Returns and refunds</h1>
      {RETURN_POLICY.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <p>
        Questions? <a href="/contact">Contact us</a>.
      </p>
    </div>
  );
}
