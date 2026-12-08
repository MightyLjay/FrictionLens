import { KeyRound, ShieldCheck, Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { hasRole } from '@fl/db';
import { formatDateTime } from '@fl/shared';
import { ConfirmSubmit } from '@/components/client';
import { PageHeader } from '@/components/common';
import { SiteSettingsForm } from '@/components/site/site-settings-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSite } from '@/lib/data';
import { requireTenant } from '@/lib/session';
import { deleteSiteAction, updateSiteSettingsAction } from '../../actions';

export const metadata: Metadata = { title: 'Site settings' };

export default async function SiteSettingsPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { ctx } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);
  const isAdmin = hasRole(ctx, 'ADMIN');

  return (
    <>
      <PageHeader title="Site settings" />
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle as="h2" className="flex items-center gap-2">
              <ShieldCheck className="size-4" aria-hidden /> Ownership
            </CardTitle>
            <CardDescription>
              {site.verifiedAt ? (
                <>
                  Verified {formatDateTime(site.verifiedAt)}
                  {site.verificationMethod ? ` with ${site.verificationMethod === 'DNS_TXT' ? 'a DNS TXT record' : site.verificationMethod === 'META_TAG' ? 'a meta tag' : 'a file'}` : ''}. We re-check it every day; if the token
                  disappears, tests pause until it is back.
                </>
              ) : (
                'Not verified. Tests cannot run until you prove you own this site.'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            {site.verifiedAt ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Not verified</Badge>}
            {site.verifiedWildcard ? <Badge>Covers {site.verifiedWildcard}</Badge> : null}
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/sites/${site.id}/verify`}>Verification instructions</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2">Details</CardTitle>
          </CardHeader>
          <CardContent>
            <SiteSettingsForm
              readOnly={!isAdmin}
              values={{
                name: site.name,
                environment: site.environment,
                siteType: site.siteType,
                monthlyVisitors: site.monthlyVisitors,
                conversionRate: site.conversionRate,
                averageOrderValue: site.averageOrderValue,
                currency: site.currency,
                country: site.country,
                allowedDomains: site.allowedDomains,
                verifiedWildcard: site.verifiedWildcard,
              }}
              save={updateSiteSettingsAction.bind(null, site.id)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2" className="flex items-center gap-2">
              <KeyRound className="size-4" aria-hidden /> Test accounts
            </CardTitle>
            <CardDescription>Journeys like “Log in” use a test account you save. Passwords are encrypted and never shown in replays.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/settings/credentials?site=${site.id}`}>Manage test accounts</Link>
            </Button>
          </CardContent>
        </Card>

        {isAdmin ? (
          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle as="h2" className="text-destructive">
                Delete this site
              </CardTitle>
              <CardDescription>Deletes the site with every run, replay, finding, report and schedule. This cannot be undone.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={deleteSiteAction.bind(null, site.id)}>
                <ConfirmSubmit variant="destructive" message={`Delete ${site.name} and all of its runs, findings and reports? This cannot be undone.`}>
                  <Trash2 aria-hidden /> Delete site
                </ConfirmSubmit>
              </form>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
