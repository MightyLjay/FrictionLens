// Browser-side error reporting. Sentry starts only when NEXT_PUBLIC_SENTRY_DSN is set at build
// time; without it nothing is loaded.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

let captureTransition: ((href: string, navigationType: string) => void) | undefined;

if (dsn) {
  void import('@sentry/nextjs').then((Sentry) => {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
      tracesSampleRate: 0,
    });
    captureTransition = Sentry.captureRouterTransitionStart;
  });
}

/** Next.js calls this on every client-side navigation; Sentry uses it for navigation traces. */
export function onRouterTransitionStart(href: string, navigationType: string): void {
  captureTransition?.(href, navigationType);
}
