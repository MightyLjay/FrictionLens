import { Lock } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CheckoutSteps, OrderSummary } from '@/components/Checkout';
import { PaymentForm } from '@/components/forms';
import { formatMoney } from '@/lib/money';
import { computeTotals, readCart, readShipping } from '@/lib/store';

export const metadata: Metadata = { title: 'Checkout: payment' };

export default async function PaymentPage() {
  const [lines, shipping] = await Promise.all([readCart(), readShipping()]);
  if (lines.length === 0) redirect('/cart');
  if (!shipping) redirect('/checkout/shipping');
  const totals = computeTotals(lines, shipping.method, 'review');

  return (
    <div className="container section">
      <CheckoutSteps current="Payment" />
      <h1>Payment</h1>
      <div className="checkout-layout">
        <div>
          <p className="muted">
            <Lock aria-hidden="true" className="inline-icon" /> Enter your card details to place the order. This is a demo store: no card is
            ever charged.
          </p>
          <PaymentForm amount={formatMoney(totals.total)} />
        </div>
        <OrderSummary lines={lines} totals={totals} shippingLabel={shipping.method === 'express' ? 'Express shipping' : 'Standard shipping'} />
      </div>
    </div>
  );
}
