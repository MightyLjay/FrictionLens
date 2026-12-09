'use client';

import { ExternalLink, PlayCircle } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { SubmitButton } from '@/components/client';
import { Button } from '@/components/ui/button';

const noSubscribe = () => () => {};

/**
 * The live demo's "Start the demo" button. Hugging Face shows the demo inside a frame on its own
 * site, where browsers drop the sign-in cookie, so in a frame this opens the demo in a new tab.
 */
export function DemoStart({ action }: { action: (formData: FormData) => Promise<void> }) {
  const framed = useSyncExternalStore(noSubscribe, () => window.top !== window.self, () => false);
  const href = useSyncExternalStore(noSubscribe, () => window.location.href, () => '/signup');
  if (framed) {
    return (
      <Button asChild className="w-full">
        <a href={href} target="_blank" rel="noopener">
          Open the demo in a new tab <ExternalLink aria-hidden />
        </a>
      </Button>
    );
  }
  return (
    <form action={action}>
      <SubmitButton className="w-full" pendingText="Setting up your sandbox…">
        <PlayCircle aria-hidden /> Start the demo
      </SubmitButton>
    </form>
  );
}
