import { RotateCcw, Truck } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductArt } from '@/components/ProductArt';
import { ProductGrid } from '@/components/ProductCard';
import { addToCart } from '@/lib/actions';
import { categoryBySlug, productBySlug, productsIn } from '@/lib/catalog';
import { flawOn } from '@/lib/flags';
import { formatMoney } from '@/lib/money';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: productBySlug(slug)?.name ?? 'Not found' };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = productBySlug(slug);
  if (!product) notFound();
  const category = categoryBySlug(product.category);
  const related = productsIn(product.category).filter((p) => p.slug !== product.slug).slice(0, 3);
  const hiddenReturns = flawOn('hiddenReturns');

  return (
    <div className="container section">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <a href="/">Home</a> <span aria-hidden="true">/</span>{' '}
        {category ? (
          <>
            <a href={`/category/${category.slug}`}>{category.name}</a> <span aria-hidden="true">/</span>{' '}
          </>
        ) : null}
        <span aria-current="page">{product.name}</span>
      </nav>
      <div className="product-layout">
        <ProductArt product={product} size="large" />
        <div className="product-info">
          <h1>{product.name}</h1>
          <p className="price price-large">{formatMoney(product.price)}</p>
          <p>{product.description}</p>
          <form action={addToCart} className="buy-box">
            <input type="hidden" name="slug" value={product.slug} />
            <div className="field field-inline">
              <label htmlFor="qty">Quantity</label>
              <select id="qty" name="qty" defaultValue="1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-primary">
              Add to cart
            </button>
          </form>
          <ul className="perks" role="list">
            <li>
              <Truck aria-hidden="true" /> Free shipping on orders over $75
            </li>
            {hiddenReturns ? null : (
              <li>
                <RotateCcw aria-hidden="true" /> <a href="/returns">Free returns within 30 days</a>
              </li>
            )}
          </ul>
          <h2 className="h3">Details</h2>
          <ul className="details">
            {product.details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
      </div>
      {related.length ? (
        <section className="section" aria-labelledby="related-title">
          <h2 id="related-title">More from {category?.name ?? 'Pinecrest'}</h2>
          <ProductGrid products={related} />
        </section>
      ) : null}
    </div>
  );
}
