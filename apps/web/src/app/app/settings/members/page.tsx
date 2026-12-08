import type { Metadata } from 'next';
import Link from 'next/link';
import { hasRole, prisma } from '@fl/db';
import { planWithMoreSeats, seatUsage } from '@fl/db/services';
import { formatDate, formatRelative, getPlanLimits, pluralize } from '@fl/shared';
import { ConfirmSubmit, SubmitButton } from '@/components/client';
import { Notice } from '@/components/common';
import { ActionForm } from '@/components/settings/action-form';
import { AdminOnlyNote } from '@/components/settings/upgrade-notice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { requireTenant } from '@/lib/session';
import { changeRoleAction, inviteMemberAction, removeMemberAction, resendInvitationAction, revokeInvitationAction } from '../actions';

export const metadata: Metadata = { title: 'Members' };

const ROLE_LABELS = { OWNER: 'Owner', ADMIN: 'Admin', MEMBER: 'Member' } as const;
const ROLE_HELP = 'Owners manage billing and owners. Admins manage settings, members and integrations. Members run tests and triage findings.';

export default async function MembersPage() {
  const { org, ctx, user } = await requireTenant();
  const admin = hasRole(ctx, 'ADMIN');
  const owner = ctx.role === 'OWNER';
  const now = new Date();
  const [members, invitations, seats] = await Promise.all([
    prisma.membership.findMany({
      where: { organizationId: org.id },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.invitation.findMany({ where: { organizationId: org.id, acceptedAt: null }, orderBy: { createdAt: 'desc' } }),
    seatUsage(org.id, now),
  ]);
  const ownerCount = members.filter((m) => m.role === 'OWNER').length;
  const limits = getPlanLimits(org.plan);
  const upgrade = planWithMoreSeats(org.plan);

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        {seats.members + seats.pending} of {seats.seats} {pluralize(seats.seats, 'seat')} used on the {limits.name} plan ({pluralize(seats.members, 'member')}
        {seats.pending ? `, ${pluralize(seats.pending, 'pending invitation')}` : ''}). {ROLE_HELP}
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <Table>
            <THead>
              <TR>
                <TH>Person</TH>
                <TH>Role</TH>
                <TH>Joined</TH>
                <TH className="text-right">
                  <span className="sr-only">Actions</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {members.map((m) => {
                const self = m.userId === user.id;
                const canEditRole = admin && !self && (owner || m.role !== 'OWNER');
                const lastOwner = m.role === 'OWNER' && ownerCount <= 1;
                const canRemove = !lastOwner && (self || (admin && (owner || m.role !== 'OWNER')));
                return (
                  <TR key={m.id}>
                    <TD>
                      <div className="font-medium">
                        {m.user.name || m.user.email}
                        {self ? (
                          <Badge tone="accent" className="ml-2">
                            You
                          </Badge>
                        ) : null}
                      </div>
                      {m.user.name ? <div className="text-xs text-muted-foreground">{m.user.email}</div> : null}
                    </TD>
                    <TD>
                      {canEditRole ? (
                        <ActionForm action={changeRoleAction.bind(null, m.id)} inline>
                          <label htmlFor={`role-${m.id}`} className="sr-only">
                            Role for {m.user.email}
                          </label>
                          <Select id={`role-${m.id}`} name="role" defaultValue={m.role} className="h-8 w-28">
                            {(owner ? (['OWNER', 'ADMIN', 'MEMBER'] as const) : (['ADMIN', 'MEMBER'] as const)).map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </Select>
                          <SubmitButton size="sm" variant="outline">
                            Change
                          </SubmitButton>
                        </ActionForm>
                      ) : (
                        <Badge tone={m.role === 'OWNER' ? 'accent' : 'neutral'}>{ROLE_LABELS[m.role]}</Badge>
                      )}
                    </TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{formatDate(m.createdAt)}</TD>
                    <TD className="text-right">
                      {canRemove ? (
                        <ActionForm action={removeMemberAction.bind(null, m.id)} inline className="justify-end">
                          <ConfirmSubmit
                            size="sm"
                            variant="ghost"
                            message={self ? `Leave ${org.name}? You will lose access until someone invites you again.` : `Remove ${m.user.email} from ${org.name}?`}
                          >
                            {self ? 'Leave' : 'Remove'}
                          </ConfirmSubmit>
                        </ActionForm>
                      ) : null}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      {invitations.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Invitations</CardTitle>
            <CardDescription>Pending invitations hold a seat until they are accepted, revoked or expire.</CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            <Table>
              <THead>
                <TR>
                  <TH>Email</TH>
                  <TH>Role</TH>
                  <TH>Expires</TH>
                  <TH className="text-right">
                    <span className="sr-only">Actions</span>
                  </TH>
                </TR>
              </THead>
              <TBody>
                {invitations.map((inv) => {
                  const expired = inv.expiresAt <= now;
                  return (
                    <TR key={inv.id}>
                      <TD className="font-medium">{inv.email}</TD>
                      <TD>{ROLE_LABELS[inv.role]}</TD>
                      <TD className="whitespace-nowrap">{expired ? <Badge tone="warning">Expired</Badge> : formatRelative(inv.expiresAt, now)}</TD>
                      <TD>
                        {admin ? (
                          <div className="flex flex-wrap items-start justify-end gap-2">
                            <ActionForm action={resendInvitationAction.bind(null, inv.id)} inline className="max-w-md justify-end">
                              <SubmitButton size="sm" variant="outline" pendingText="Sending…">
                                {expired ? 'Send a new link' : 'Resend'}
                              </SubmitButton>
                            </ActionForm>
                            <form action={revokeInvitationAction.bind(null, inv.id)}>
                              <ConfirmSubmit size="sm" variant="ghost" message={`Revoke the invitation for ${inv.email}?`}>
                                Revoke
                              </ConfirmSubmit>
                            </form>
                          </div>
                        ) : null}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <Card className="lg:max-w-3xl">
        <CardHeader>
          <CardTitle>Invite someone</CardTitle>
          <CardDescription>They get an email with a link that works for 7 days. They sign in with the address you enter.</CardDescription>
        </CardHeader>
        <CardContent>
          {!admin ? (
            <AdminOnlyNote />
          ) : seats.available <= 0 ? (
            <Notice
              tone="warning"
              title={`All ${pluralize(seats.seats, 'seat')} on the ${limits.name} plan are in use.`}
              action={
                upgrade ? (
                  <Button asChild size="sm">
                    <Link href="/app/settings/billing">Upgrade for more seats</Link>
                  </Button>
                ) : undefined
              }
            >
              Remove a member or revoke a pending invitation to free a seat
              {upgrade ? `, or upgrade to ${getPlanLimits(upgrade).name} for ${getPlanLimits(upgrade).seats} seats` : ''}.
            </Notice>
          ) : (
            <ActionForm action={inviteMemberAction}>
              <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                <Field id="invite-email" label="Email address">
                  <Input id="invite-email" name="email" type="email" required autoComplete="off" placeholder="teammate@example.com" />
                </Field>
                <Field id="invite-role" label="Role">
                  <Select id="invite-role" name="role" defaultValue="MEMBER">
                    <option value="MEMBER">Member</option>
                    <option value="ADMIN">Admin</option>
                  </Select>
                </Field>
              </div>
              <div>
                <SubmitButton pendingText="Sending…">Send invitation</SubmitButton>
              </div>
            </ActionForm>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
