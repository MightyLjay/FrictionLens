import { Menu } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/client';
import { Logo } from '@/components/common';
import { Button } from '@/components/ui/button';
import { demoMode } from '@fl/shared/server';
import { getSessionUser } from '@/lib/session';

const NAV = [
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#personas', label: 'Personas' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/sample-report', label: 'Sample report' },
  { href: '/docs/api', label: 'API' },
];

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  const cta = user ? (
    <Button asChild size="sm">
      <Link href="/app">Open dashboard</Link>
    </Button>
  ) : (
    <>
      <Button asChild size="sm" variant="ghost">
        <Link href="/login">Sign in</Link>
      </Button>
      <Button asChild size="sm">
        <Link href="/signup">{demoMode() ? 'Try the demo' : 'Start free'}</Link>
      </Button>
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" aria-label="FrictionLens home">
            <Logo />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <div className="hidden items-center gap-1 sm:flex">{cta}</div>
            <details className="relative md:hidden">
              <summary className="flex size-9 cursor-pointer list-none items-center justify-center rounded-md hover:bg-accent [&::-webkit-details-marker]:hidden" aria-label="Menu">
                <Menu className="size-5" aria-hidden />
              </summary>
              <div className="absolute right-0 mt-2 grid w-56 gap-1 rounded-lg border bg-card p-2 shadow-lg">
                {NAV.map((n) => (
                  <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-sm hover:bg-accent">
                    {n.label}
                  </Link>
                ))}
                <div className="mt-1 grid gap-1 border-t pt-2 sm:hidden">{cta}</div>
              </div>
            </details>
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="border-t">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm sm:grid-cols-[1fr_auto] sm:px-6">
          <div className="grid gap-2">
            <Logo />
            <p className="max-w-sm text-muted-foreground">
              AI personas test your website in a real browser and show you where customers get stuck. Personas are simulations; confirm important findings with real users.
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-2">
            <Link href="/pricing" className="text-muted-foreground hover:text-foreground">
              Pricing
            </Link>
            <Link href="/sample-report" className="text-muted-foreground hover:text-foreground">
              Sample report
            </Link>
            <Link href="/docs/api" className="text-muted-foreground hover:text-foreground">
              API docs
            </Link>
            <Link href="/#faq" className="text-muted-foreground hover:text-foreground">
              FAQ
            </Link>
            <Link href="/login" className="text-muted-foreground hover:text-foreground">
              Sign in
            </Link>
            <Link href="/signup" className="text-muted-foreground hover:text-foreground">
              Create an account
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
