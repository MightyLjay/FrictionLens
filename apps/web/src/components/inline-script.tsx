'use client';

/**
 * An inline script that runs during HTML parsing only. On the client it renders as
 * text/plain, so React does not warn about rendering a <script> (for example when an
 * error boundary re-renders the root layout). See the Next.js guide "Preventing flash
 * before hydration".
 */
export function InlineScript({ html }: { html: string }) {
  return <script type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
