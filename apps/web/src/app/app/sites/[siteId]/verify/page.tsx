import type { Metadata } from 'next';
import Link from 'next/link';
import { isDemoShopUrl, verificationInstructions } from '@fl/shared/server';
import { PageHeader } from '@/components/common';
import { VerificationPanel } from '@/components/site/verification-panel';
import { Button } from '@/components/ui/button';
import { getSite } from '@/lib/data';
import { requireTenant } from '@/lib/session';
import { checkVerificationAction } from '../../actions';

export const metadata: Metadata = { title: 'Verify ownership' };

export default async function VerifyPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { ctx } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);
  return (
    <>
      <PageHeader
        title="Verify ownership"
        description="FrictionLens only tests sites you own. Add a token, then check."
        actions={
          site.verifiedAt ? (
            <Button asChild variant="outline">
              <Link href={`/app/sites/${site.id}`}>Back to overview</Link>
            </Button>
          ) : null
        }
      />
      <VerificationPanel
        instructions={verificationInstructions(site.baseUrl, site.verificationToken)}
        verified={!!site.verifiedAt}
        lastError={site.verificationError}
        isDemoShop={isDemoShopUrl(site.baseUrl)}
        check={checkVerificationAction.bind(null, site.id)}
      />
    </>
  );
}
