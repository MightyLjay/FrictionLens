import { ExternalLink, ShieldAlert, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SiteTabs } from '@/components/site/site-tabs';
import { Badge } from '@/components/ui/badge';
import { getSite } from '@/lib/data';
import { requireTenant } from '@/lib/session';

export default async function SiteLayout({ children, params }: { children: ReactNode; params: Promise<{ siteId: string }> }) {
  const { ctx } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Link href="/app" className="text-muted-foreground hover:text-foreground">
          Sites
        </Link>
        <span aria-hidden className="text-muted-foreground">
          /
        </span>
        <span className="font-medium">{site.name}</span>
        <a href={site.baseUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          {site.baseUrl} <ExternalLink className="size-3" aria-hidden />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        {site.verifiedAt ? (
          <Badge tone="success">
            <ShieldCheck aria-hidden /> Verified
          </Badge>
        ) : (
          <Badge tone="warning">
            <ShieldAlert aria-hidden /> Not verified
          </Badge>
        )}
        {site.environment === 'STAGING' ? <Badge>Staging</Badge> : null}
      </div>
      <SiteTabs siteId={site.id} />
      {children}
    </>
  );
}
