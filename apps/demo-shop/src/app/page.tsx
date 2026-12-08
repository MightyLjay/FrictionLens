import { Leaf, ShieldCheck, Truck } from 'lucide-react';
import { ProductGrid } from '@/components/ProductCard';
import { CATEGORIES, featuredProducts, productsIn } from '@/lib/catalog';
import { flawOn } from '@/lib/flags';
import { HERO_HEIGHT, HERO_WIDTH } from '@/lib/hero';

export default function HomePage() {
  // Flaw 6: a 4 MB uncompressed PNG instead of a compressed WebP.
  const heroSrc = flawOn('heavyHero') ? '/images/hero.png' : '/images/hero.webp';
  return (
    <>
      <section className="hero">
        <img className="hero-img" src={heroSrc} width={HERO_WIDTH} height={HERO_HEIGHT} alt="Misty pine forest on the mountains at sunrise" fetchPriority="high" />
        <div className="container">
          <div className="hero-copy">
            <p className="eyebrow">New season · Free shipping over $75</p>
            <h1>Gear for slow mornings outdoors</h1>
            <p>Enamel mugs, wool blankets and tents that last. Made for weekends that start with coffee by the fire.</p>
            <a className="btn btn-light" href="/category/camp-kitchen">
              Shop the collection
            </a>
          </div>
        </div>
      </section>

      <section className="container section" aria-labelledby="categories-title">
        <h2 id="categories-title">Shop by category</h2>
        <ul className="category-tiles" role="list">
          {CATEGORIES.map((c) => (
            <li key={c.slug}>
              <a className="category-tile" href={`/category/${c.slug}`}>
                <span className="category-name">{c.name}</span>
                <span className="muted">{c.blurb}</span>
                <span className="category-count">{productsIn(c.slug).length} products</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="container section" aria-labelledby="favourites-title">
        <h2 id="favourites-title">Customer favourites</h2>
        <ProductGrid products={featuredProducts()} />
      </section>

      <section className="container section" aria-labelledby="promise-title">
        <h2 id="promise-title">The Pinecrest promise</h2>
        <ul className="promises" role="list">
          <li>
            <Truck aria-hidden="true" />
            <div>
              <h3>Free shipping over $75</h3>
              <p className="muted">Orders leave our Bend, Oregon workshop within two business days.</p>
            </div>
          </li>
          <li>
            <ShieldCheck aria-hidden="true" />
            <div>
              <h3>Built to last</h3>
              <p className="muted">Cast iron, wool, canvas and steel, with a lifetime warranty on our cookware.</p>
            </div>
          </li>
          <li>
            <Leaf aria-hidden="true" />
            <div>
              <h3>Made responsibly</h3>
              <p className="muted">Certified down, recycled packaging and fair wages at every workshop we use.</p>
            </div>
          </li>
        </ul>
      </section>
    </>
  );
}
