import { ScrollText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { hasRole, prisma } from '@fl/db';
import { formatDateTime } from '@fl/shared';
import { EmptyState } from '@/components/common';
import { AdminOnlyNote } from '@/components/settings/upgrade-notice';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { requireTenant } from '@/lib/session';
import { param } from '@/lib/utils';

export const metadata: Metadata = { title: 'Audit log' };

const PAGE_SIZE = 50;

const ACTION_LABELS: Record<string, string> = {
  'organization.created': 'Created the organization',
  'organization.updated': 'Updated organization settings',
  'organization.white_label_updated': 'Changed report branding',
  'organization.allowlist_token_regenerated': 'Regenerated the allowlist token',
  'member.invited': 'Invited a member',
  'member.invitation_resent': 'Resent an invitation',
  'member.invitation_revoked': 'Revoked an invitation',
  'member.joined': 'Joined the organization',
  'member.left': 'Left the organization',
  'member.removed': 'Removed a member',
  'member.role_changed': 'Changed a member’s role',
  'api_key.created': 'Created an API key',
  'api_key.revoked': 'Revoked an API key',
  'webhook.created': 'Added a webhook',
  'webhook.updated': 'Edited a webhook',
  'webhook.enabled': 'Turned a webhook on',
  'webhook.disabled': 'Turned a webhook off',
  'webhook.secret_rotated': 'Rotated a webhook secret',
  'webhook.deleted': 'Deleted a webhook',
  'slack.connected': 'Connected Slack',
  'slack.updated': 'Changed Slack settings',
  'slack.disconnected': 'Disconnected Slack',
  'credential.created': 'Saved a test credential',
  'credential.updated': 'Edited a test credential',
  'credential.deleted': 'Deleted a test credential',
  'billing.checkout_started': 'Opened Stripe Checkout',
  'billing.subscription_updated': 'Subscription changed',
  'billing.subscription_canceled': 'Subscription canceled',
  'billing.payment_failed': 'A payment failed',
};

function describe(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const text = action.replace(/[._]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function details(metadata: unknown): string {
  if (!metadata || typeof metadata !== 'object') return '';
  const parts = Object.entries(metadata as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
  const text = parts.join(' · ');
  return text.length > 220 ? `${text.slice(0, 219)}…` : text;
}

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { org, ctx } = await requireTenant();
  if (!hasRole(ctx, 'ADMIN')) return <AdminOnlyNote />;
  const before = param((await searchParams).before);
  const cursor = before && /^[a-z0-9]{10,40}$/i.test(before) ? before : undefined;
  const rows = await prisma.auditLog.findMany({
    where: { organizationId: org.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: { user: { select: { email: true, name: true } } },
  });
  const page = rows.slice(0, PAGE_SIZE);
  const next = rows.length > PAGE_SIZE ? page[page.length - 1]?.id : undefined;

  if (!page.length) {
    return (
      <EmptyState icon={ScrollText} title={cursor ? 'No older entries' : 'Nothing recorded yet'}>
        {cursor ? <Link href="/app/settings/audit-log">Back to the newest entries</Link> : 'Changes to settings, members, sites and findings appear here.'}
      </EmptyState>
    );
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">Who changed what in {org.name}, newest first. Entries without a person came from the API, Stripe or a scheduled job.</p>
      <Card>
        <CardContent className="px-0 py-2">
          <Table>
            <THead>
              <TR>
                <TH>When</TH>
                <TH>Who</TH>
                <TH>What</TH>
                <TH>Details</TH>
              </TR>
            </THead>
            <TBody>
              {page.map((row) => (
                <TR key={row.id}>
                  <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.createdAt)}</TD>
                  <TD className="max-w-48 truncate" title={row.user?.email ?? undefined}>
                    {row.user ? row.user.name || row.user.email : <span className="text-muted-foreground">System or API</span>}
                  </TD>
                  <TD className="whitespace-nowrap">{describe(row.action)}</TD>
                  <TD className="max-w-md text-xs break-words text-muted-foreground">{details(row.metadata)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
      <div className="flex gap-2">
        {cursor ? (
          <Button asChild variant="outline" size="sm">
            <Link href="/app/settings/audit-log">Newest</Link>
          </Button>
        ) : null}
        {next ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/app/settings/audit-log?before=${next}`}>Older entries</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
