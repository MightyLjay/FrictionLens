'use client';

import { useEffect } from 'react';
import { reportClientError } from '@/lib/report-error';
import './globals.css';

// Replaces the root layout when it fails, so it brings its own document, styles and theme.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportClientError(error);
    try {
      const t = localStorage.getItem('fl-theme');
      const dark = t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.classList.toggle('dark', dark);
    } catch {
      // Storage can be blocked; the light theme is fine.
    }
  }, [error]);
  const digest = error instanceof Error && 'digest' in error ? String((error as Error & { digest?: string }).digest ?? '') : '';
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <title>Something went wrong · FrictionLens</title>
        <main id="main" className="mx-auto grid min-h-dvh max-w-lg content-center justify-items-center gap-4 px-4 py-16 text-center">
          <p className="font-semibold tracking-tight">FrictionLens</p>
          <h1 className="text-2xl font-semibold tracking-tight">Something went wrong on our side</h1>
          <p className="text-muted-foreground">The page could not load. Try again in a moment.</p>
          {digest ? <p className="font-mono text-xs text-muted-foreground">Reference: {digest}</p> : null}
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => retry()}
              className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Try again
            </button>
            {/* A plain link: the router may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium hover:bg-accent">
              Home page
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
