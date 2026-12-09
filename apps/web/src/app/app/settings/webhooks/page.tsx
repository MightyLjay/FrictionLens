import { Webhook as WebhookIcon } from 'lucide-react';
import type { Metadata } from 'next';
import { hasRole, prisma } from '@fl/db';
import { MAX_WEBHOOKS } from '@fl/db/services';
import { formatRelative, planHasFeature, WEBHOOK_EVENTS, type WebhookEvent } from '@fl/shared';
import { ConfirmSubmit, CopyButton, SubmitButton } from '@/components/client';
import { EmptyState } from '@/components/common';
import { ActionForm } from '@/components/settings/action-form';
import { AdminOnlyNote, UpgradeNotice } from '@/components/settings/upgrade-notice';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Field, Input } from '@/components/ui/field';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { requireTenant } from '@/lib/session';
import {
  createWebhookAction,
  deleteWebhookAction,
  rotateWebhookSecretAction,
  testWebhookAction,
  toggleWebhookAction,
  updateWebhookAction,
} from '../actions';

export const metadata: Metadata = { title: 'Webhooks' };

const EVENT_HELP: Record<WebhookEvent, string> = {
  'batch.completed': 'A test batch finished and its report is ready (scores, counts and links).',
  'finding.created': 'A batch found a new problem.',
  'finding.regressed': 'A problem marked resolved came back.',
};

const VERIFY_SNIPPET = `import crypto from 'node:crypto';

// header = request.headers['x-frictionlens-signature'], rawBody = the unparsed request body
export function verifyFrictionLens(secret, rawBody, header) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false; // replay window
  const expected = crypto.createHmac('sha256', secret).update(\`\${parts.t}.\${rawBody}\`).digest('hex');
  return expected.length === parts.v1?.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}`;

function EventCheckboxes({ selected, idPrefix }: { selected: string[]; idPrefix: string }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Events</legend>
      {WEBHOOK_EVENTS.map((e) => (
        <label key={e} htmlFor={`${idPrefix}-${e}`} className="flex items-start gap-2 text-sm">
          <Checkbox id={`${idPrefix}-${e}`} name="events" value={e} defaultChecked={selected.includes(e)} className="mt-0.5" />
          <span>
            <code className="font-mono text-xs">{e}</code>
            <span className="block text-xs text-muted-foreground">{EVENT_HELP[e]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function deliveryTone(status: string) {
  return status === 'SUCCEEDED' ? 'success' : status === 'FAILED' ? 'danger' : 'neutral';
}

export default async function WebhooksPage() {
  const { org, ctx } = await requireTenant();
  const admin = hasRole(ctx, 'ADMIN');
  const enabled = planHasFeature(org.plan, 'webhooks');
  const [webhooks, deliveries] = await Promise.all([
    prisma.webhook.findMany({ where: { organizationId: org.id }, orderBy: { createdAt: 'asc' } }),
    prisma.webhookDelivery.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: { webhook: { select: { url: true } } },
    }),
  ]);

  return (
    <div className="grid gap-6">
      {!enabled ? <UpgradeNotice feature="webhooks">Send batch results and new findings to your own systems as signed HTTP requests.</UpgradeNotice> : null}

      {webhooks.length ? (
        <div className="grid gap-4">
          {webhooks.map((w) => (
            <Card key={w.id}>
              <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="font-mono text-sm break-all">{w.url}</CardTitle>
                  <CardDescription>
                    {w.events.join(', ')} ·{' '}
                    {w.lastDeliveryAt
                      ? `last delivery ${formatRelative(w.lastDeliveryAt)} (${w.lastDeliveryStatus ? `HTTP ${w.lastDeliveryStatus}` : 'no response'})`
                      : 'no deliveries yet'}
                  </CardDescription>
                </div>
                <Badge tone={w.enabled ? 'success' : 'neutral'}>{w.enabled ? 'On' : 'Off'}</Badge>
              </CardHeader>
              {admin ? (
                <CardContent className="grid gap-4">
                  <div className="flex flex-wrap items-start gap-2">
                    <ActionForm action={testWebhookAction.bind(null, w.id)} inline className="max-w-md">
                      <SubmitButton size="sm" variant="outline" disabled={!w.enabled || !enabled} pendingText="Queuing…">
                        Send test event
                      </SubmitButton>
                    </ActionForm>
                    <ActionForm action={toggleWebhookAction.bind(null, w.id, !w.enabled)} inline className="max-w-md">
                      <SubmitButton size="sm" variant="outline" disabled={!w.enabled && !enabled}>
                        {w.enabled ? 'Turn off' : 'Turn on'}
                      </SubmitButton>
                    </ActionForm>
                    <ActionForm action={rotateWebhookSecretAction.bind(null, w.id)} inline className="max-w-xl">
                      <ConfirmSubmit size="sm" variant="outline" message="Create a new signing secret? The old one stops working immediately.">
                        Rotate secret
                      </ConfirmSubmit>
                    </ActionForm>
                    <form action={deleteWebhookAction.bind(null, w.id)}>
                      <ConfirmSubmit size="sm" variant="ghost" message={`Delete the webhook for ${w.url}? Its delivery history is deleted too.`}>
                        Delete
                      </ConfirmSubmit>
                    </form>
                  </div>
                  <details className="rounded-md border p-3">
                    <summary className="cursor-pointer text-sm font-medium">Edit URL and events</summary>
                    <ActionForm action={updateWebhookAction.bind(null, w.id)} className="mt-3">
                      <Field id={`url-${w.id}`} label="Endpoint URL">
                        <Input id={`url-${w.id}`} name="url" type="url" defaultValue={w.url} required />
                      </Field>
                      <EventCheckboxes selected={w.events} idPrefix={`ev-${w.id}`} />
                      <div>
                        <SubmitButton size="sm">Save webhook</SubmitButton>
                      </div>
                    </ActionForm>
                  </details>
                </CardContent>
              ) : null}
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon={WebhookIcon} title="No webhooks yet">
          Add an endpoint to get a signed POST when a batch finishes or a problem appears.
        </EmptyState>
      )}

      <Card className="lg:max-w-3xl">
        <CardHeader>
          <CardTitle>Add a webhook</CardTitle>
          <CardDescription>
            Up to {MAX_WEBHOOKS}. Failed deliveries are retried 3 times with exponential backoff. The endpoint must be reachable from the internet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!admin ? (
            <AdminOnlyNote />
          ) : (
            <ActionForm action={createWebhookAction}>
              <fieldset disabled={!enabled} className="grid gap-4">
                <Field id="wh-url" label="Endpoint URL">
                  <Input id="wh-url" name="url" type="url" required placeholder="https://example.com/hooks/frictionlens" />
                </Field>
                <EventCheckboxes selected={[...WEBHOOK_EVENTS]} idPrefix="ev-new" />
                <div>
                  <SubmitButton pendingText="Adding…">Add webhook</SubmitButton>
                </div>
              </fieldset>
            </ActionForm>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent deliveries</CardTitle>
          <CardDescription>The last 25 attempts across all webhooks.</CardDescription>
        </CardHeader>
        <CardContent className={deliveries.length ? 'px-0 pb-2' : undefined}>
          {deliveries.length ? (
            <Table>
              <THead>
                <TR>
                  <TH>When</TH>
                  <TH>Event</TH>
                  <TH>Endpoint</TH>
                  <TH>Result</TH>
                  <TH>Attempts</TH>
                </TR>
              </THead>
              <TBody>
                {deliveries.map((d) => (
                  <TR key={d.id}>
                    <TD className="whitespace-nowrap text-muted-foreground">{formatRelative(d.createdAt)}</TD>
                    <TD>
                      <code className="font-mono text-xs">{d.event}</code>
                    </TD>
                    <TD className="max-w-xs truncate font-mono text-xs" title={d.webhook.url}>
                      {d.webhook.url}
                    </TD>
                    <TD>
                      <Badge tone={deliveryTone(d.status)}>
                        {d.status === 'SUCCEEDED' ? 'Delivered' : d.status === 'FAILED' ? 'Failed' : 'Pending'}
                        {d.responseStatus ? ` · ${d.responseStatus}` : ''}
                      </Badge>
                      {d.error ? <div className="mt-1 max-w-xs truncate text-xs text-muted-foreground" title={d.error}>{d.error}</div> : null}
                    </TD>
                    <TD className="tabular-nums">{d.attempts}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing delivered yet.</p>
          )}
        </CardContent>
      </Card>

      <Card className="lg:max-w-3xl">
        <CardHeader>
          <CardTitle>Verify signatures</CardTitle>
          <CardDescription>
            Each request carries <code className="font-mono text-xs">X-FrictionLens-Signature: t=&lt;unix time&gt;,v1=&lt;hex&gt;</code>, an HMAC-SHA256 of{' '}
            <code className="font-mono text-xs">{'`${t}.${rawBody}`'}</code> with your signing secret, plus <code className="font-mono text-xs">X-FrictionLens-Event</code> and{' '}
            <code className="font-mono text-xs">X-FrictionLens-Delivery</code> (unique per delivery; use it to ignore duplicates).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          <pre tabIndex={0} className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">{VERIFY_SNIPPET}</pre>
          <div>
            <CopyButton value={VERIFY_SNIPPET} label="Copy code" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
