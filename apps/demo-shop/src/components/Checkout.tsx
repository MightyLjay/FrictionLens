import type { CartLine, Totals } from '@/lib/store';
import { formatMoney } from '@/lib/money';

const STEPS = ['Shipping', 'Review', 'Payment'] as const;

export function CheckoutSteps({ current }: { current: (typeof STEPS)[number] }) {
  return (
    <nav aria-label="Checkout progress">
      <ol className="steps" role="list">
        {STEPS.map((s, i) => (
          <li key={s} className={s === current ? 'step step-current' : 'step'} aria-current={s === current ? 'step' : undefined}>
            <span className="step-number" aria-hidden="true">
              {i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function OrderSummary({
  lines,
  totals,
  shippingLabel,
  title = 'Order summary',
}: {
  lines: CartLine[];
  totals: Totals;
  shippingLabel: string | null;
  title?: string;
}) {
  return (
    <section className="summary" aria-labelledby="summary-title">
      <h2 id="summary-title">{title}</h2>
      <ul className="summary-items" role="list">
        {lines.map((l) => (
          <li key={l.product.slug}>
            <span>
              {l.product.name} × {l.qty}
            </span>
            <span>{formatMoney(l.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <table className="totals">
        <tbody>
          <tr>
            <th scope="row">Subtotal</th>
            <td>{formatMoney(totals.subtotal)}</td>
          </tr>
          {shippingLabel !== null ? (
            <tr>
              <th scope="row">{shippingLabel}</th>
              <td>{totals.shipping === 0 ? 'Free' : formatMoney(totals.shipping)}</td>
            </tr>
          ) : (
            <tr>
              <th scope="row">Shipping</th>
              <td>Calculated at checkout</td>
            </tr>
          )}
          {totals.handling > 0 ? (
            <tr>
              <th scope="row">Handling fee</th>
              <td>{formatMoney(totals.handling)}</td>
            </tr>
          ) : null}
          <tr className="total-row">
            <th scope="row">{shippingLabel === null ? 'Estimated total' : 'Total'}</th>
            <td>{formatMoney(totals.total)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
