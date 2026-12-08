import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductGrid } from '@/components/ProductCard';
import { categoryBySlug, productsIn } from '@/lib/catalog';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: categoryBySlug(slug)?.name ?? 'Not found' };
}

export default async function CategoryPage({ params }: Props) {
  const { slug } = await params;
  const category = categoryBySlug(slug);
  if (!category) notFound();
  const products = productsIn(category.slug);
  return (
    <div className="container section">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <a href="/">Home</a> <span aria-hidden="true">/</span> <span aria-current="page">{category.name}</span>
      </nav>
      <h1>{category.name}</h1>
      <p className="lead muted">{category.blurb}</p>
      <p className="muted">{products.length} products</p>
      <ProductGrid products={products} headingLevel={2} />
    </div>
  );
}
