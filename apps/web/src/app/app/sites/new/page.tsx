import type { Metadata } from 'next';
import { env } from '@fl/shared/server';
import { PageHeader } from '@/components/common';
import { NewSiteForm } from '@/components/site/new-site-form';
import { Card, CardContent } from '@/components/ui/card';
import { requireTenant } from '@/lib/session';
import { createSiteAction } from '../actions';

export const metadata: Metadata = { title: 'Add a site' };

export default async function NewSitePage() {
  await requireTenant();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Add a site" description="Next you will prove you own it. Then you can run tests." />
      <Card>
        <CardContent className="pt-5">
          <NewSiteForm action={createSiteAction} demoShopUrl={env().DEMO_SHOP_URL} />
        </CardContent>
      </Card>
    </div>
  );
}
