import { KeyRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { hasRole, prisma } from '@fl/db';
import { MAX_API_KEYS } from '@fl/db/services';
import { formatDate, formatRelative, planHasFeature } from '@fl/shared';
import { appUrl } from '@fl/shared/server';
import { ConfirmSubmit, CopyButton, SubmitButton } from '@/components/client';
import { EmptyState } from '@/components/common';
import { ActionForm } from '@/components/settings/action-form';
import { AdminOnlyNote, UpgradeNotice } from '@/components/settings/upgrade-notice';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { requireTenant } from '@/lib/session';
import { createApiKeyAction, revokeApiKeyAction } from '../actions';

export const metadata: Metadata = { title: 'API keys' };

export default async function ApiKeysPage() {
  const { org, ctx } = await requireTenant();
  const admin = hasRole(ctx, 'ADMIN');
  const enabled = planHasFeature(org.plan, 'api');
  const keys = await prisma.apiKey.findMany({ where: { organizationId: org.id }, orderBy: { createdAt: 'desc' } });
  const creatorIds = [...new Set(keys.map((k) => k.createdById).filter((id): id is string => !!id))];
  const creators = creatorIds.length ? await prisma.user.findMany({ where: { id: { in: creatorIds } }, select: { id: true, email: true, name: true } }) : [];
  const creatorName = new Map(creators.map((u) => [u.id, u.name || u.email || 'Unknown']));
  const example = `curl -X POST ${appUrl('/api/v1/sites/SITE_ID/batches')} \\
  -H "Authorization: Bearer $FRICTIONLENS_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"commitSha":"abc1234"}'`;

  return (
    <div className="grid gap-6">
      {!enabled ? (
        <UpgradeNotice feature="api">Start tests from CI, read results and update findings with the REST API and the GitHub Action.</UpgradeNotice>
      ) : null}

      <Card className="lg:max-w-3xl">
        <CardHeader>
          <CardTitle>Create an API key</CardTitle>
          <CardDescription>
            Keys can start batches, read batches and findings, and change finding status for every site in {org.name}. Requests are limited to 60 per minute per key. See
            the{' '}
            <Link href="/docs/api" className="text-primary underline underline-offset-2">
              API reference
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!admin ? (
            <AdminOnlyNote />
          ) : (
            <ActionForm action={createApiKeyAction}>
              <fieldset disabled={!enabled} className="grid gap-4">
                <Field id="key-name" label="Name" hint="Where the key is used, e.g. “GitHub Actions”.">
                  <Input id="key-name" name="name" required maxLength={60} placeholder="GitHub Actions" />
                </Field>
                <div>
                  <SubmitButton pendingText="Creating…">Create key</SubmitButton>
                </div>
              </fieldset>
            </ActionForm>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Keys</CardTitle>
          <CardDescription>
            {keys.length} of {MAX_API_KEYS}. Only the first characters are shown; the full key was displayed once when it was created.
          </CardDescription>
        </CardHeader>
        <CardContent className={keys.length ? 'px-0 pb-2' : undefined}>
          {keys.length ? (
            <Table>
              <THead>
                <TR>
                  <TH>Name</TH>
                  <TH>Key</TH>
                  <TH>Created</TH>
                  <TH>Last used</TH>
                  <TH className="text-right">
                    <span className="sr-only">Actions</span>
                  </TH>
                </TR>
              </THead>
              <TBody>
                {keys.map((k) => (
                  <TR key={k.id}>
                    <TD className="font-medium">{k.name}</TD>
                    <TD>
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{k.prefix}…</code>
                    </TD>
                    <TD className="whitespace-nowrap text-muted-foreground">
                      {formatDate(k.createdAt)}
                      {k.createdById ? ` by ${creatorName.get(k.createdById) ?? 'a former member'}` : ''}
                    </TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{k.lastUsedAt ? formatRelative(k.lastUsedAt) : 'Never'}</TD>
                    <TD className="text-right">
                      {admin ? (
                        <form action={revokeApiKeyAction.bind(null, k.id)}>
                          <ConfirmSubmit size="sm" variant="ghost" message={`Revoke “${k.name}”? Anything using it stops working immediately.`}>
                            Revoke
                          </ConfirmSubmit>
                        </form>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <EmptyState icon={KeyRound} title="No API keys yet">
              Create one to start tests from your deploy pipeline.
            </EmptyState>
          )}
        </CardContent>
      </Card>

      <Card className="lg:max-w-3xl">
        <CardHeader>
          <CardTitle>Start a batch from CI</CardTitle>
          <CardDescription>Without journeyIds and personaIds, the site&apos;s on-deploy schedule (or its defaults) decides what runs.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          <pre tabIndex={0} className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">{example}</pre>
          <div>
            <CopyButton value={example} label="Copy example" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
