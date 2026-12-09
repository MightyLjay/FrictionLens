// Sends an error caught by a client error boundary to Sentry, when NEXT_PUBLIC_SENTRY_DSN is set.
export function reportClientError(error: unknown): void {
  console.error(error);
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()) return;
  void import('@sentry/nextjs').then((Sentry) => Sentry.captureException(error)).catch(() => undefined);
}
