import type { Metadata } from 'next';
import { ProductGrid } from '@/components/ProductCard';
import { searchProducts } from '@/lib/catalog';

export const metadata: Metadata = { title: 'Search' };

type Props = { searchParams: Promise<{ q?: string | string[] }> };

export default async function SearchPage({ searchParams }: Props) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 80) ?? '';
  const results = q ? searchProducts(q) : [];
  return (
    <div className="container section">
      <h1>Search</h1>
      <form action="/search" method="get" role="search" className="search-form search-form-page">
        <label htmlFor="q-page" className="sr-only">
          Search products
        </label>
        <input id="q-page" name="q" type="search" defaultValue={q} placeholder="Search gear" />
        <button type="submit" className="btn btn-small">
          Search
        </button>
      </form>
      {q ? (
        results.length ? (
          <>
            <p className="muted" role="status">
              {results.length} {results.length === 1 ? 'product matches' : 'products match'} “{q}”.
            </p>
            <ProductGrid products={results} headingLevel={2} />
          </>
        ) : (
          <p role="status">No products match “{q}”. Try “mug”, “tent” or “socks”.</p>
        )
      ) : (
        <p className="muted">Type what you’re looking for, like “coffee” or “sleeping bag”.</p>
      )}
    </div>
  );
}
