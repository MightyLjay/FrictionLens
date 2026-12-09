// Browser-side error reporting. Sentry starts only when NEXT_PUBLIC_SENTRY_DSN is set at build
// time; without it nothing is loaded.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (dsn) {
  void import('@sentry/nextjs').then((Sentry) => {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
      tracesSampleRate: 0,
    });
  });
}
