import { KeySquare } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { hasRole, prisma } from '@fl/db';
import { maskCredentialUsername, MAX_CREDENTIALS_PER_SITE } from '@fl/db/services';
import { formatRelative } from '@fl/shared';
import { encryptionConfigured } from '@fl/shared/server';
import { ConfirmSubmit } from '@/components/client';
import { EmptyState, Notice } from '@/components/common';
import { CredentialForm } from '@/components/settings/credential-form';
import { AdminOnlyNote } from '@/components/settings/upgrade-notice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireTenant } from '@/lib/session';
import { param } from '@/lib/utils';
import { deleteCredentialAction, saveCredentialAction } from '../actions';

export const metadata: Metadata = { title: 'Test credentials' };

export default async function CredentialsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { org, ctx } = await requireTenant();
  const admin = hasRole(ctx, 'ADMIN');
  const sp = await searchParams;
  const [sites, credentials] = await Promise.all([
    prisma.site.findMany({ where: { organizationId: org.id }, select: { id: true, name: true, baseUrl: true }, orderBy: { createdAt: 'asc' } }),
    prisma.siteCredential.findMany({ where: { organizationId: org.id }, orderBy: [{ siteId: 'asc' }, { createdAt: 'asc' }] }),
  ]);
  const requestedSite = param(sp.site);
  const preselected = sites.find((s) => s.id === requestedSite)?.id ?? sites[0]?.id ?? '';
  const ordered = [...sites].sort((a, b) => (a.id === preselected ? -1 : b.id === preselected ? 1 : 0));

  if (!sites.length) {
    return (
      <EmptyState
        icon={KeySquare}
        title="Add a site first"
        action={
          <Button asChild>
            <Link href="/app/sites/new">Add a site</Link>
          </Button>
        }
      >
        Test logins and test cards belong to a site.
      </EmptyState>
    );
  }

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground lg:max-w-3xl">
        Personas use these to log in or pay on your site, so journeys like “log in” or “change my plan” can be tested. Passwords and card details are encrypted with the
        server&apos;s ENCRYPTION_KEY and replaced by placeholders before anything reaches the AI or the recorded steps. Use dedicated test accounts, never a real
        person&apos;s.
      </p>
      {!encryptionConfigured() ? (
        <Notice tone="warning" title="ENCRYPTION_KEY is not set on the server.">
          Credentials cannot be saved until it is. Run <code className="rounded bg-muted px-1">pnpm bootstrap</code> or set it in .env.
        </Notice>
      ) : null}

      {ordered.map((site) => {
        const rows = credentials.filter((c) => c.siteId === site.id);
        return (
          <Card key={site.id} id={`site-${site.id}`}>
            <CardHeader>
              <CardTitle>{site.name}</CardTitle>
              <CardDescription>
                {site.baseUrl} · {rows.length} of {MAX_CREDENTIALS_PER_SITE} saved
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {rows.length ? (
                <ul className="grid gap-3">
                  {rows.map((c) => (
                    <li key={c.id} className="rounded-md border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium">
                            {c.label}{' '}
                            <Badge tone="neutral" className="ml-1">
                              {c.kind === 'TEST_CARD' ? 'Test card' : 'Account'}
                            </Badge>
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {maskCredentialUsername(c.kind, c.username)} · updated {formatRelative(c.updatedAt)}
                          </p>
                          {c.notes ? <p className="mt-1 text-sm">{c.notes}</p> : null}
                        </div>
                        {admin ? (
                          <form action={deleteCredentialAction.bind(null, c.id)}>
                            <ConfirmSubmit size="sm" variant="ghost" message={`Delete “${c.label}”? Journeys that need it will stop at the login step.`}>
                              Delete
                            </ConfirmSubmit>
                          </form>
                        ) : null}
                      </div>
                      {admin ? (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-sm font-medium text-primary">Edit</summary>
                          <div className="mt-3">
                            <CredentialForm
                              sites={sites}
                              editing
                              values={{
                                siteId: c.siteId,
                                label: c.label,
                                kind: c.kind,
                                username: c.kind === 'TEST_CARD' ? '' : c.username,
                                notes: c.notes ?? '',
                              }}
                              save={saveCredentialAction.bind(null, c.id)}
                              submitLabel="Save changes"
                            />
                            {c.kind === 'TEST_CARD' ? (
                              <p className="mt-2 text-xs text-muted-foreground">For safety the saved card number is not shown; enter it again to save changes.</p>
                            ) : null}
                          </div>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No test credentials for this site.</p>
              )}
            </CardContent>
          </Card>
        );
      })}

      <Card className="lg:max-w-3xl">
        <CardHeader>
          <CardTitle>Add a test credential</CardTitle>
        </CardHeader>
        <CardContent>
          {admin ? (
            <CredentialForm
              sites={sites}
              editing={false}
              values={{ siteId: preselected, label: '', kind: 'ACCOUNT', username: '', notes: '' }}
              save={saveCredentialAction.bind(null, null)}
              submitLabel="Save credential"
            />
          ) : (
            <AdminOnlyNote />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
