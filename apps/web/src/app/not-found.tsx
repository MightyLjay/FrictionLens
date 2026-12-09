import { SearchX } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/common';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Link href="/" aria-label="FrictionLens home">
            <Logo />
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto grid w-full max-w-lg flex-1 content-center justify-items-center gap-4 px-4 py-16 text-center">
        <SearchX className="size-10 text-muted-foreground" aria-hidden />
        <h1 className="text-2xl font-semibold tracking-tight">We could not find that page</h1>
        <p className="text-muted-foreground">
          The link may be old, or the page may have been deleted. If someone shared it with you, it may belong to a team you are not part of.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href="/app">Go to your dashboard</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">Home page</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
