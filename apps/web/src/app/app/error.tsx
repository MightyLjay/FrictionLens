'use client';

import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { reportClientError } from '@/lib/report-error';
import { EmptyState } from '@/components/common';
import { Button } from '@/components/ui/button';

/** Errors inside the dashboard keep the sidebar and header, so people can move on. */
export default function DashboardError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);
  const digest = error instanceof Error && 'digest' in error ? String((error as Error & { digest?: string }).digest ?? '') : '';
  return (
    <div className="py-10">
      <title>Something went wrong · FrictionLens</title>
      <h1 className="sr-only">Something went wrong</h1>
      <EmptyState
        icon={TriangleAlert}
        title="This page could not load"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => retry()}>Try again</Button>
            <Button asChild variant="outline">
              <Link href="/app">All sites</Link>
            </Button>
          </div>
        }
      >
        Something went wrong on our side. Your data is safe. Try again, and if it keeps happening, tell us the reference
        {digest ? (
          <>
            : <code>{digest}</code>
          </>
        ) : (
          ' shown in the browser console'
        )}
        .
      </EmptyState>
    </div>
  );
}
