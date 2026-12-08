import type { Metadata } from 'next';
import { hasRole, prisma } from '@fl/db';
import { formatRelative, planHasFeature, SEVERITIES, SEVERITY_LABELS } from '@fl/shared';
import { encryptionConfigured } from '@fl/shared/server';
import { ConfirmSubmit, SubmitButton } from '@/components/client';
import { Notice } from '@/components/common';
import { ActionForm } from '@/components/settings/action-form';
import { AdminOnlyNote, UpgradeNotice } from '@/components/settings/upgrade-notice';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { requireTenant } from '@/lib/session';
import { disconnectSlackAction, saveSlackAction, testSlackAction } from '../actions';

export const metadata: Metadata = { title: 'Slack' };

function SeveritySelect({ id, value }: { id: string; value: string }) {
  return (
    <Select id={id} name="minSeverity" defaultValue={value}>
      {SEVERITIES.map((s) => (
        <option key={s} value={s}>
          {SEVERITY_LABELS[s]}
          {s === 'LOW' ? ' and above (everything)' : s === 'CRITICAL' ? ' only' : ' and above'}
        </option>
      ))}
    </Select>
  );
}

export default async function SlackPage() {
  const { org, ctx } = await requireTenant();
  const admin = hasRole(ctx, 'ADMIN');
  const enabled = planHasFeature(org.plan, 'slack');
  const slack = await prisma.slackIntegration.findUnique({ where: { organizationId: org.id } });

  return (
    <div className="grid gap-6 lg:max-w-3xl">
      {!enabled ? <UpgradeNotice feature="slack">Post new and returning problems to a Slack channel after every batch.</UpgradeNotice> : null}
      {!encryptionConfigured() ? (
        <Notice tone="warning" title="ENCRYPTION_KEY is not set on the server.">
          The Slack URL is stored encrypted, so it cannot be saved until ENCRYPTION_KEY is set.
        </Notice>
      ) : null}

      {slack ? (
        <Card>
          <CardHeader>
            <CardTitle>Connected to #{slack.channelName}</CardTitle>
            <CardDescription>
              After each batch, new or returning problems rated {SEVERITY_LABELS[slack.minSeverity].toLowerCase()} or worse are posted with the personas affected and a link to the
              report. Connected {formatRelative(slack.createdAt)}.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {admin ? (
              <>
                <div className="flex flex-wrap items-start gap-2">
                  <ActionForm action={testSlackAction} inline className="max-w-xl">
                    <SubmitButton size="sm" variant="outline" disabled={!enabled} pendingText="Sending…">
                      Send a test message
                    </SubmitButton>
                  </ActionForm>
                  <form action={disconnectSlackAction}>
                    <ConfirmSubmit size="sm" variant="ghost" message="Disconnect Slack? Alerts stop until you connect it again.">
                      Disconnect
                    </ConfirmSubmit>
                  </form>
                </div>
                <ActionForm action={saveSlackAction}>
                  <fieldset disabled={!enabled} className="grid gap-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field id="slack-channel" label="Channel name" hint="For the messages here; the webhook decides the channel.">
                        <Input id="slack-channel" name="channelName" defaultValue={slack.channelName} required maxLength={80} />
                      </Field>
                      <Field id="slack-severity" label="Post problems rated">
                        <SeveritySelect id="slack-severity" value={slack.minSeverity} />
                      </Field>
                    </div>
                    <Field id="slack-url" label="New webhook URL (optional)" hint="Leave empty to keep the saved URL.">
                      <Input id="slack-url" name="webhookUrl" type="url" autoComplete="off" placeholder="https://hooks.slack.com/services/…" />
                    </Field>
                    <div>
                      <SubmitButton size="sm">Save</SubmitButton>
                    </div>
                  </fieldset>
                </ActionForm>
              </>
            ) : (
              <AdminOnlyNote />
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Connect Slack</CardTitle>
            <CardDescription>FrictionLens posts through a Slack incoming webhook. It can only post to that one channel; it cannot read anything.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>In Slack, open your workspace&apos;s app settings and create an app (or use an existing one) with Incoming Webhooks turned on.</li>
              <li>Choose “Add New Webhook to Workspace” and pick the channel for alerts.</li>
              <li>Copy the webhook URL (it starts with https://hooks.slack.com/) and paste it below.</li>
            </ol>
            {admin ? (
              <ActionForm action={saveSlackAction}>
                <fieldset disabled={!enabled} className="grid gap-4">
                  <Field id="slack-url-new" label="Webhook URL">
                    <Input id="slack-url-new" name="webhookUrl" type="url" required autoComplete="off" placeholder="https://hooks.slack.com/services/…" />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field id="slack-channel-new" label="Channel name">
                      <Input id="slack-channel-new" name="channelName" required maxLength={80} placeholder="site-alerts" />
                    </Field>
                    <Field id="slack-severity-new" label="Post problems rated">
                      <SeveritySelect id="slack-severity-new" value="HIGH" />
                    </Field>
                  </div>
                  <div>
                    <SubmitButton pendingText="Connecting…">Connect Slack</SubmitButton>
                  </div>
                </fieldset>
              </ActionForm>
            ) : (
              <AdminOnlyNote />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
