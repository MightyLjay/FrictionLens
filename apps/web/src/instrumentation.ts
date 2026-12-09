// Server-side error reporting. Sentry starts only when SENTRY_DSN is set; without it this file
// does nothing and @sentry/nextjs is never loaded.
import type { Instrumentation } from 'next';

const dsn = process.env.SENTRY_DSN?.trim();

export async function register(): Promise<void> {
  if (!dsn) return;
  if (process.env.NEXT_RUNTIME === 'nodejs' || process.env.NEXT_RUNTIME === 'edge') {
    const Sentry = await import('@sentry/nextjs');
    Sentry.init({
      dsn,
      environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
      // Errors only: performance tracing is off to keep the free Sentry quota for errors.
      tracesSampleRate: 0,
    });
  }
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!dsn) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.captureRequestError(...args);
};
