'use client';

import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { reportClientError } from '@/lib/report-error';
import { Logo } from '@/components/common';
import { Button } from '@/components/ui/button';

export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);
  const digest = error instanceof Error && 'digest' in error ? String((error as Error & { digest?: string }).digest ?? '') : '';
  return (
    <div className="flex min-h-dvh flex-col">
      <title>Something went wrong · FrictionLens</title>
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Link href="/" aria-label="FrictionLens home">
            <Logo />
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto grid w-full max-w-lg flex-1 content-center justify-items-center gap-4 px-4 py-16 text-center">
        <TriangleAlert className="size-10 text-sev-high" aria-hidden />
        <h1 className="text-2xl font-semibold tracking-tight">Something went wrong on our side</h1>
        <p className="text-muted-foreground">Nothing you did caused this. Try again, and if it keeps happening, tell us the reference below.</p>
        {digest ? <p className="font-mono text-xs text-muted-foreground">Reference: {digest}</p> : null}
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => retry()}>Try again</Button>
          <Button asChild variant="outline">
            <Link href="/">Home page</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
