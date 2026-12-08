import type { Metadata } from 'next';
import { OrderSummary } from '@/components/Checkout';
import { ProductArt } from '@/components/ProductArt';
import { updateCartLine } from '@/lib/actions';
import { productBySlug } from '@/lib/catalog';
import { formatMoney } from '@/lib/money';
import { cartCount, computeTotals, MAX_QTY, readCart } from '@/lib/store';

export const metadata: Metadata = { title: 'Your cart' };

type Props = { searchParams: Promise<{ added?: string }> };

export default async function CartPage({ searchParams }: Props) {
  const { added } = await searchParams;
  const lines = await readCart();
  const count = cartCount(lines);
  const addedProduct = added ? productBySlug(added) : undefined;
  const totals = computeTotals(lines, null, 'cart');

  return (
    <div className="container section">
      <h1>Your cart</h1>
      {addedProduct ? (
        <p role="status" className="notice">
          Added {addedProduct.name}. {count} {count === 1 ? 'item' : 'items'} in your cart.
        </p>
      ) : null}
      {lines.length === 0 ? (
        <div className="empty">
          <p>Your cart is empty.</p>
          <a className="btn btn-primary" href="/">
            Continue shopping
          </a>
        </div>
      ) : (
        <div className="cart-layout">
          <table className="cart-table">
            <caption className="sr-only">Items in your cart</caption>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Price</th>
                <th scope="col">Quantity</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.product.slug}>
                  <td>
                    <div className="cart-product">
                      <ProductArt product={l.product} size="thumb" />
                      <a href={`/product/${l.product.slug}`}>{l.product.name}</a>
                    </div>
                  </td>
                  <td>{formatMoney(l.product.price)}</td>
                  <td>
                    <form action={updateCartLine} className="qty-form">
                      <input type="hidden" name="slug" value={l.product.slug} />
                      <label htmlFor={`qty-${l.product.slug}`} className="sr-only">
                        Quantity of {l.product.name}
                      </label>
                      <select id={`qty-${l.product.slug}`} name="qty" defaultValue={String(l.qty)}>
                        {Array.from({ length: MAX_QTY }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                      <button type="submit" name="intent" value="update" className="btn btn-small btn-quiet">
                        Update
                      </button>
                      <button type="submit" name="intent" value="remove" className="btn btn-small btn-quiet" aria-label={`Remove ${l.product.name}`}>
                        Remove
                      </button>
                    </form>
                  </td>
                  <td>{formatMoney(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            <OrderSummary lines={lines} totals={totals} shippingLabel={null} />
            <a className="btn btn-primary btn-block" href="/checkout/shipping">
              Checkout
            </a>
            <p className="muted small">
              {count} {count === 1 ? 'item' : 'items'} in your cart.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
