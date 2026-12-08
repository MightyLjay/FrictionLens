import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CheckoutSteps, OrderSummary } from '@/components/Checkout';
import { flawOn } from '@/lib/flags';
import { computeTotals, readCart, readShipping } from '@/lib/store';

export const metadata: Metadata = { title: 'Checkout: review' };

export default async function ReviewPage() {
  const [lines, shipping] = await Promise.all([readCart(), readShipping()]);
  if (lines.length === 0) redirect('/cart');
  if (!shipping) redirect('/checkout/shipping');
  // Flaw 1 adds a handling fee here, the first time it is ever shown.
  const totals = computeTotals(lines, shipping.method, 'review');
  // Flaw 2: light grey text on white, about 2:1 contrast.
  const proceedClass = flawOn('lowContrast') ? 'btn btn-faint' : 'btn btn-primary';

  return (
    <div className="container section">
      <CheckoutSteps current="Review" />
      <h1>Review your order</h1>
      <div className="checkout-layout">
        <div>
          <section className="panel" aria-labelledby="ship-to">
            <h2 id="ship-to">Shipping to</h2>
            <p>
              {shipping.fullName}
              <br />
              {shipping.address}
              <br />
              {shipping.postalCode} {shipping.city}
              <br />
              {shipping.country}
            </p>
            <p className="muted">
              {shipping.method === 'express' ? 'Express delivery, 1–2 business days' : 'Standard delivery, 4–6 business days'} · Receipt to {shipping.email}
            </p>
            <a href="/checkout/shipping">Edit shipping details</a>
          </section>
          <div className="actions">
            <a className={proceedClass} href="/checkout/payment">
              Proceed
            </a>
          </div>
        </div>
        <OrderSummary lines={lines} totals={totals} shippingLabel={shipping.method === 'express' ? 'Express shipping' : 'Standard shipping'} />
      </div>
    </div>
  );
}
