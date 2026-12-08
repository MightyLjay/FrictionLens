'use client';

import { Search } from 'lucide-react';
import { useState } from 'react';

/**
 * Flaw 3: on phones, search is only reachable through this icon button. It has no text and
 * no accessible name, so shoppers have to guess what it does.
 */
export function MobileSearchToggle() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="icon-link mobile-only" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Search aria-hidden="true" />
      </button>
      {open ? (
        <form action="/search" method="get" role="search" className="mobile-search-panel mobile-only">
          <label htmlFor="q-mobile-panel" className="sr-only">
            Search products
          </label>
          <input id="q-mobile-panel" name="q" type="search" placeholder="Search gear" autoFocus />
          <button type="submit" className="btn btn-small">
            Go
          </button>
        </form>
      ) : null}
    </>
  );
}
