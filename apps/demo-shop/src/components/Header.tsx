import { ShoppingBag, TreePine, UserRound } from 'lucide-react';
import { CATEGORIES } from '@/lib/catalog';
import { flawOn } from '@/lib/flags';
import { cartCount, readRawCart, readUser } from '@/lib/store';
import { MobileSearchToggle } from './MobileSearchToggle';

export async function Header() {
  const [lines, user] = await Promise.all([readRawCart(), readUser()]);
  const count = cartCount(lines);
  const unlabeledIcons = flawOn('unlabeledIcons');
  const hiddenMobileSearch = flawOn('mobileSearch');

  return (
    <header className="site-header">
      <div className="container header-row">
        <a href="/" className="brand">
          <TreePine aria-hidden="true" className="brand-mark" />
          <span>Pinecrest Supply Co.</span>
        </a>
        <nav aria-label="Shop categories" className="desktop-only">
          <ul className="cat-nav" role="list">
            {CATEGORIES.map((c) => (
              <li key={c.slug}>
                <a href={`/category/${c.slug}`}>{c.name}</a>
              </li>
            ))}
          </ul>
        </nav>
        <form action="/search" method="get" role="search" className="search-form desktop-only">
          <label htmlFor="q-desktop" className="sr-only">
            Search products
          </label>
          <input id="q-desktop" name="q" type="search" placeholder="Search gear" />
          <button type="submit" className="btn btn-small">
            Search
          </button>
        </form>
        <div className="header-icons">
          {hiddenMobileSearch ? <MobileSearchToggle /> : null}
          {/* Flaw 5: icon-only links without text or aria-label. */}
          <a href="/account" className="icon-link">
            <UserRound aria-hidden="true" />
            {unlabeledIcons ? null : <span className="icon-text">{user ? 'Account' : 'Sign in'}</span>}
          </a>
          <a href="/cart" className="icon-link" data-cart-count={count}>
            <ShoppingBag aria-hidden="true" />
            {unlabeledIcons ? null : <span className="icon-text">Cart</span>}
            {count > 0 ? (
              <span className="badge" aria-hidden={unlabeledIcons ? true : undefined}>
                {count}
              </span>
            ) : null}
          </a>
        </div>
      </div>
      {hiddenMobileSearch ? null : (
        <form action="/search" method="get" role="search" className="container mobile-search mobile-only">
          <label htmlFor="q-mobile" className="mobile-search-label">
            Search products
          </label>
          <div className="mobile-search-row">
            <input id="q-mobile" name="q" type="search" placeholder="Mugs, tents, socks…" />
            <button type="submit" className="btn btn-small">
              Search
            </button>
          </div>
        </form>
      )}
      <nav aria-label="Shop categories" className="mobile-only">
        <ul className="container cat-nav cat-nav-mobile" role="list">
          {CATEGORIES.map((c) => (
            <li key={c.slug}>
              <a href={`/category/${c.slug}`}>{c.name}</a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
