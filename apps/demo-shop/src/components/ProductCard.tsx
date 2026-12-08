import type { Product } from '@/lib/catalog';
import { formatMoney } from '@/lib/money';
import { ProductArt } from './ProductArt';

export function ProductCard({ product, headingLevel = 3 }: { product: Product; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <article className="card">
      <a href={`/product/${product.slug}`} className="card-link">
        <ProductArt product={product} />
        <Heading className="card-title">{product.name}</Heading>
      </a>
      <p className="muted card-summary">{product.summary}</p>
      <p className="price">{formatMoney(product.price)}</p>
    </article>
  );
}

export function ProductGrid({ products, headingLevel }: { products: Product[]; headingLevel?: 2 | 3 }) {
  return (
    <ul className="grid" role="list">
      {products.map((p) => (
        <li key={p.slug}>
          <ProductCard product={p} headingLevel={headingLevel} />
        </li>
      ))}
    </ul>
  );
}
