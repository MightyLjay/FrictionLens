'use client';

import { Download, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

type PdfResponse = { status: 'ready'; url: string } | { status: 'pending' | 'unavailable'; message: string } | { error: string };

const POLL_MS = 2500;
const GIVE_UP_MS = 120_000;

/**
 * Downloads the report PDF. If the worker has not rendered it yet, asks for it and polls
 * until it is ready (rendering takes a few seconds).
 */
export function DownloadPdfButton({ endpoint, variant = 'default' }: { endpoint: string; variant?: 'default' | 'outline' }) {
  const [state, setState] = useState<{ busy: boolean; message: string | null; error: boolean }>({ busy: false, message: null, error: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const started = useRef(0);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function attempt() {
    let body: PdfResponse;
    try {
      const res = await fetch(endpoint, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      body = (await res.json()) as PdfResponse;
    } catch {
      setState({ busy: false, message: 'Could not reach the server. Check your connection and try again.', error: true });
      return;
    }
    if ('error' in body) {
      setState({ busy: false, message: body.error, error: true });
      return;
    }
    if (body.status === 'ready') {
      setState({ busy: false, message: null, error: false });
      window.location.assign(body.url);
      return;
    }
    if (Date.now() - started.current > GIVE_UP_MS) {
      setState({ busy: false, message: 'The PDF is taking longer than expected. Make sure the worker is running, then try again.', error: true });
      return;
    }
    setState({ busy: true, message: body.message, error: body.status === 'unavailable' });
    timer.current = setTimeout(attempt, POLL_MS);
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        type="button"
        variant={variant}
        disabled={state.busy}
        onClick={() => {
          started.current = Date.now();
          setState({ busy: true, message: null, error: false });
          void attempt();
        }}
      >
        {state.busy ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
        {state.busy ? 'Preparing PDF…' : 'Download PDF'}
      </Button>
      <span role="status" aria-live="polite" className={state.error ? 'max-w-xs text-right text-xs text-destructive' : 'max-w-xs text-right text-xs text-muted-foreground'}>
        {state.message}
      </span>
    </span>
  );
}
