import type { Metadata } from 'next';
import Link from 'next/link';
import { getPlanLimits } from '@fl/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireTenant } from '@/lib/session';

export const metadata: Metadata = { title: 'Data retention' };

export default async function RetentionPage() {
  const { org } = await requireTenant();
  const limits = getPlanLimits(org.plan);
  const longest = Math.max(...(['FREE', 'STARTER', 'GROWTH', 'AGENCY'] as const).map((p) => getPlanLimits(p).retentionDays));

  return (
    <div className="grid gap-6 lg:max-w-3xl">
      <Card>
        <CardHeader>
          <CardTitle>
            Media is kept for {limits.retentionDays} days on the {limits.name} plan
          </CardTitle>
          <CardDescription>
            A nightly job (02:30 UTC) deletes recordings for runs that finished more than {limits.retentionDays} days ago.
            {limits.retentionDays < longest ? (
              <>
                {' '}
                Paid plans keep them for {longest} days.{' '}
                <Link href="/app/settings/billing" className="text-primary underline underline-offset-2">
                  See plans
                </Link>
                .
              </>
            ) : null}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <div>
            <h3 className="font-medium">Deleted after {limits.retentionDays} days</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Step screenshots</li>
              <li>Run videos</li>
              <li>Playwright traces</li>
            </ul>
          </div>
          <div>
            <h3 className="font-medium">Kept while your account exists</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Findings, their status history and suggested fixes</li>
              <li>Reports and their scores (screenshots inside old reports disappear with the media)</li>
              <li>Run outcomes, step actions and the personas&apos; think-aloud text</li>
              <li>The audit log</li>
            </ul>
          </div>
          <div>
            <h3 className="font-medium">Deleted right away</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Everything for a site when you delete the site, including its recordings</li>
              <li>A saved test credential when you delete it</li>
            </ul>
          </div>
          <p className="text-muted-foreground">
            Test runs only ever use generated test identities or the test credentials you save; personas never enter real personal data. Saved passwords are encrypted,
            and recorded steps store placeholders instead of saved passwords and card details.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
