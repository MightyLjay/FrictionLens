import Link from 'next/link';
import type { ReactNode } from 'react';
import { prisma } from '@fl/db';
import { currentUsage, workerStatus } from '@fl/db/services';
import { PLAN_LIMITS, formatRelative } from '@fl/shared';
import { demoMode, isAdminEmail } from '@fl/shared/server';
import { AppShell } from '@/components/app-shell';
import { Notice } from '@/components/common';
import { Button } from '@/components/ui/button';
import { accountLabel, requireTenant } from '@/lib/session';
import { signOutAction } from '../(auth)/actions';
import { switchOrganization } from './actions';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const tenant = await requireTenant();
  const [memberships, { usage, org }, worker] = await Promise.all([
    prisma.membership.findMany({ where: { userId: tenant.user.id }, include: { organization: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' } }),
    currentUsage(tenant.org.id),
    workerStatus(),
  ]);
  const limits = PLAN_LIMITS[org.plan];
  // The live demo has no billing: a sandbox keeps its 8 runs, and a new sandbox gets 8 more.
  const demo = demoMode();

  const banners = (
    <div className="mx-auto grid w-full max-w-7xl gap-2 px-4 pt-4 empty:hidden sm:px-6 lg:px-8">
      {demo && (usage.blocked || usage.warning) ? (
        <Notice
          tone={usage.blocked ? 'warning' : 'info'}
          title={`This sandbox has used ${usage.used} of its ${usage.limit} runs.`}
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/sample-report">Sample report</Link>
            </Button>
          }
        >
          To run more, sign out and start a new demo. The sample report shows all six personas on three journeys.
        </Notice>
      ) : usage.blocked ? (
        <Notice
          tone="danger"
          title={`You have used all ${usage.limit} runs in your ${limits.name} plan this period.`}
          action={
            <Button asChild size="sm">
              <Link href="/app/settings/billing">Upgrade</Link>
            </Button>
          }
        >
          New runs are blocked until {formatRelative(org.periodResetsAt)} or until you upgrade.
        </Notice>
      ) : usage.warning ? (
        <Notice
          tone="warning"
          title={`You have used ${usage.used} of ${usage.limit} runs (${usage.percent}%) this period.`}
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/app/settings/billing">See plans</Link>
            </Button>
          }
        >
          Runs reset {formatRelative(org.periodResetsAt)}.
        </Notice>
      ) : null}
      {!worker.online ? (
        <Notice tone="warning" title="No test worker is online.">
          Queued runs will wait until a worker starts. Locally, <code className="rounded bg-muted px-1">pnpm dev</code> starts it.
        </Notice>
      ) : worker.llmConfigured === false ? (
        <Notice tone="warning" title="AI is not configured on the worker.">
          Runs will stop with “AI not configured”. Set <code className="rounded bg-muted px-1">ANTHROPIC_API_KEY</code> on the worker (or run{' '}
          <code className="rounded bg-muted px-1">ant auth login</code> there) and restart it.
        </Notice>
      ) : null}
    </div>
  );

  return (
    <AppShell
      banners={banners}
      orgs={memberships.map((m) => m.organization)}
      currentOrgId={tenant.org.id}
      userEmail={accountLabel(tenant.user)}
      isAdmin={isAdminEmail(tenant.user.email)}
      switchOrg={switchOrganization}
      signOut={signOutAction}
    >
      {children}
    </AppShell>
  );
}
