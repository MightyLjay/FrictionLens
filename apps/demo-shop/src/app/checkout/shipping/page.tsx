import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CheckoutSteps, OrderSummary } from '@/components/Checkout';
import { ShippingForm } from '@/components/forms';
import { computeTotals, COUNTRIES, readCart, readShipping } from '@/lib/store';

export const metadata: Metadata = { title: 'Checkout: shipping' };

export default async function ShippingPage() {
  const [lines, saved] = await Promise.all([readCart(), readShipping()]);
  if (lines.length === 0) redirect('/cart');
  const totals = computeTotals(lines, saved?.method ?? 'standard', 'shipping');
  const initial: Record<string, string> = saved
    ? { ...saved }
    : { fullName: '', email: '', address: '', city: '', postalCode: '', country: 'United States', method: 'standard' };

  return (
    <div className="container section">
      <CheckoutSteps current="Shipping" />
      <h1>Shipping details</h1>
      <div className="checkout-layout">
        <ShippingForm initial={initial} countries={COUNTRIES} />
        <OrderSummary lines={lines} totals={totals} shippingLabel={saved?.method === 'express' ? 'Express shipping' : 'Standard shipping'} />
      </div>
    </div>
  );
}
