// Stripe webhook endpoint (section 11). Point Stripe (or `stripe listen --forward-to
// localhost:3000/api/stripe/webhook`) here and put the signing secret in STRIPE_WEBHOOK_SECRET.
import { errorStatus } from '@fl/db';
import { billingConfigured, constructStripeEvent, handleStripeEvent } from '@fl/db/services';
import { createLogger, env } from '@fl/shared/server';

export const dynamic = 'force-dynamic';

const log = createLogger('web.stripe');

export async function POST(req: Request) {
  if (!billingConfigured() || !env().STRIPE_WEBHOOK_SECRET) {
    return Response.json({ error: 'Billing is not configured on this server.' }, { status: 503 });
  }
  const body = await req.text();
  let event;
  try {
    event = constructStripeEvent(body, req.headers.get('stripe-signature'));
  } catch (err) {
    log.warn({ err: (err as Error).message }, 'rejected a Stripe webhook with a bad signature');
    return Response.json({ error: 'Invalid signature.' }, { status: 400 });
  }
  try {
    const outcome = await handleStripeEvent(event);
    log.info({ type: event.type, id: event.id, outcome }, 'Stripe event processed');
    return Response.json({ received: true, outcome });
  } catch (err) {
    // A 5xx makes Stripe retry later; handlers are safe to run again.
    const status = errorStatus(err);
    log.error({ err, type: event.type, id: event.id }, 'Stripe event failed');
    return Response.json({ error: 'Event processing failed.' }, { status: status >= 500 ? status : 500 });
  }
}
