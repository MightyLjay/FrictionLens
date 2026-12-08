import { CATEGORIES } from '@/lib/catalog';
import { flawOn } from '@/lib/flags';

export function Footer() {
  const hiddenReturns = flawOn('hiddenReturns');
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <section aria-labelledby="footer-shop">
          <h2 id="footer-shop" className="footer-heading">
            Shop
          </h2>
          <ul role="list">
            {CATEGORIES.map((c) => (
              <li key={c.slug}>
                <a href={`/category/${c.slug}`}>{c.name}</a>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="footer-care">
          <h2 id="footer-care" className="footer-heading">
            Customer care
          </h2>
          <ul role="list">
            <li>
              <a href="/contact">Contact us</a>
            </li>
            <li>
              <a href="/shipping">Shipping &amp; delivery</a>
            </li>
            <li>
              {/* Flaw 8: the return policy hides behind a cryptic legal reference. */}
              {hiddenReturns ? <a href="/terms#section-7">T&amp;Cs §7</a> : <a href="/returns">Returns &amp; refunds</a>}
            </li>
            <li>
              <a href="/account">Your account</a>
            </li>
          </ul>
        </section>
        <section aria-labelledby="footer-about">
          <h2 id="footer-about" className="footer-heading">
            Pinecrest
          </h2>
          <ul role="list">
            <li>
              <a href="/about">Our story</a>
            </li>
            {hiddenReturns ? null : (
              <li>
                <a href="/terms">Terms &amp; conditions</a>
              </li>
            )}
          </ul>
        </section>
      </div>
      <div className="container footer-note">
        <p>© 2026 Pinecrest Supply Co. · Bend, Oregon</p>
        <p>A fictional demo store used to show FrictionLens. Nothing here is for sale.</p>
      </div>
    </footer>
  );
}
