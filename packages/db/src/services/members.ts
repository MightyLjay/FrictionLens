// Members, roles and invitations. Seats come from the plan; pending invitations hold a seat
// until they expire. Roles rank OWNER > ADMIN > MEMBER.
import { ChangeRoleInputSchema, getPlanLimits, InviteMemberInputSchema, type Plan } from '@fl/shared';
import { randomToken, sha256Hex } from '@fl/shared/server';
import type { Invitation, Membership, Role } from '../generated/prisma/client';
import { prisma } from '../index';
import { ForbiddenError, found, LimitError, NotFoundError, requireRole, scoped, ValidationError, type TenantContext } from '../tenant';
import { audit } from './common';

export const INVITATION_TTL_DAYS = 7;

const PLAN_ORDER: Plan[] = ['FREE', 'STARTER', 'GROWTH', 'AGENCY'];

/** Invitation tokens are stored hashed; the raw token only travels in the email link. */
export function hashInvitationToken(token: string): string {
  return sha256Hex(`invitation:${token.trim()}`);
}

/** The cheapest plan with more seats than `plan`, for upgrade prompts. */
export function planWithMoreSeats(plan: Plan): Plan | undefined {
  const seats = getPlanLimits(plan).seats;
  return PLAN_ORDER.slice(PLAN_ORDER.indexOf(plan) + 1).find((p) => getPlanLimits(p).seats > seats);
}

export interface SeatUsage {
  plan: Plan;
  seats: number;
  members: number;
  pending: number;
  available: number;
}

export async function seatUsage(organizationId: string, now = new Date()): Promise<SeatUsage> {
  const [org, members, pending] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { plan: true } }),
    prisma.membership.count({ where: { organizationId } }),
    prisma.invitation.count({ where: { organizationId, acceptedAt: null, expiresAt: { gt: now } } }),
  ]);
  const seats = getPlanLimits(org.plan).seats;
  return { plan: org.plan, seats, members, pending, available: Math.max(0, seats - members - pending) };
}

/** Creates (or renews) an invitation. Returns the raw token for the email link. */
export async function inviteMember(ctx: TenantContext, raw: unknown, now = new Date()): Promise<{ invitation: Invitation; token: string }> {
  requireRole(ctx, 'ADMIN');
  const input = InviteMemberInputSchema.parse(raw);
  const already = await prisma.membership.findFirst({
    where: scoped(ctx, { user: { email: { equals: input.email, mode: 'insensitive' as const } } }),
    select: { id: true },
  });
  if (already) throw new ValidationError(`${input.email} is already a member of this organization.`);

  const existing = await prisma.invitation.findUnique({
    where: { organizationId_email: { organizationId: ctx.organizationId, email: input.email } },
  });
  const renewing = !!existing && !existing.acceptedAt && existing.expiresAt > now;
  const seats = await seatUsage(ctx.organizationId, now);
  if (!renewing && seats.available <= 0) {
    const limits = getPlanLimits(seats.plan);
    throw new LimitError(
      `The ${limits.name} plan includes ${limits.seats} seat${limits.seats === 1 ? '' : 's'}, and all of them are taken by members or pending invitations.`,
      planWithMoreSeats(seats.plan),
    );
  }

  const token = randomToken(32);
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_DAYS * 24 * 3600 * 1000);
  const invitation = await prisma.invitation.upsert({
    where: { organizationId_email: { organizationId: ctx.organizationId, email: input.email } },
    create: {
      organizationId: ctx.organizationId,
      email: input.email,
      role: input.role,
      token: hashInvitationToken(token),
      invitedById: ctx.userId,
      expiresAt,
    },
    update: { role: input.role, token: hashInvitationToken(token), invitedById: ctx.userId, expiresAt, acceptedAt: null },
  });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: renewing ? 'member.invitation_resent' : 'member.invited',
    targetType: 'Invitation',
    targetId: invitation.id,
    metadata: { email: input.email, role: input.role },
  });
  return { invitation, token };
}

export async function revokeInvitation(ctx: TenantContext, invitationId: string): Promise<void> {
  requireRole(ctx, 'ADMIN');
  const invitation = found(await prisma.invitation.findFirst({ where: scoped(ctx, { id: invitationId }) }), 'Invitation not found');
  await prisma.invitation.delete({ where: { id: invitation.id } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'member.invitation_revoked',
    targetType: 'Invitation',
    targetId: invitation.id,
    metadata: { email: invitation.email },
  });
}

export interface InvitationPreview {
  organizationName: string;
  email: string;
  role: Role;
  state: 'valid' | 'expired' | 'used';
}

/** What the accept page shows. Null when the token matches nothing. */
export async function previewInvitation(token: string, now = new Date()): Promise<InvitationPreview | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const invitation = await prisma.invitation.findUnique({
    where: { token: hashInvitationToken(token) },
    include: { organization: { select: { name: true } } },
  });
  if (!invitation) return null;
  return {
    organizationName: invitation.organization.name,
    email: invitation.email,
    role: invitation.role,
    state: invitation.acceptedAt ? 'used' : invitation.expiresAt <= now ? 'expired' : 'valid',
  };
}

/** Adds the signed-in user to the inviting organization. Their email must match the invitation. */
export async function acceptInvitation(
  user: { id: string; email: string | null },
  token: string,
  now = new Date(),
): Promise<{ organizationId: string; organizationName: string }> {
  const invitation = await prisma.invitation.findUnique({
    where: { token: hashInvitationToken(token) },
    include: { organization: true },
  });
  if (!invitation) throw new NotFoundError('This invitation link is not valid. Ask the person who invited you for a new one.');
  if (invitation.acceptedAt) throw new ValidationError('This invitation has already been used.');
  if (invitation.expiresAt <= now) throw new ValidationError('This invitation has expired. Ask the person who invited you to send a new one.');
  if (!user.email || user.email.toLowerCase() !== invitation.email.toLowerCase()) {
    throw new ForbiddenError(`This invitation was sent to ${invitation.email}. Sign in with that address to accept it.`);
  }

  const org = invitation.organization;
  await prisma.$transaction(async (tx) => {
    const existing = await tx.membership.findUnique({ where: { userId_organizationId: { userId: user.id, organizationId: org.id } } });
    if (!existing) {
      const members = await tx.membership.count({ where: { organizationId: org.id } });
      if (members >= getPlanLimits(org.plan).seats) {
        throw new LimitError(`${org.name} has no free seats left. Ask an owner to upgrade the plan or remove a member.`);
      }
      await tx.membership.create({ data: { userId: user.id, organizationId: org.id, role: invitation.role } });
    }
    await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: now } });
    await tx.user.update({ where: { id: user.id }, data: { defaultOrganizationId: org.id } });
    await audit(tx, {
      organizationId: org.id,
      userId: user.id,
      action: 'member.joined',
      targetType: 'Invitation',
      targetId: invitation.id,
      metadata: { email: invitation.email, role: invitation.role },
    });
  });
  return { organizationId: org.id, organizationName: org.name };
}

async function ownerCount(organizationId: string): Promise<number> {
  return prisma.membership.count({ where: { organizationId, role: 'OWNER' } });
}

export async function changeMemberRole(ctx: TenantContext, raw: unknown): Promise<Membership> {
  requireRole(ctx, 'ADMIN');
  const input = ChangeRoleInputSchema.parse(raw);
  const membership = found(await prisma.membership.findFirst({ where: scoped(ctx, { id: input.membershipId }) }), 'Member not found');
  if (membership.role === input.role) return membership;
  if ((membership.role === 'OWNER' || input.role === 'OWNER') && ctx.role !== 'OWNER') {
    throw new ForbiddenError('Only an owner can add or remove owners.');
  }
  if (membership.role === 'OWNER' && (await ownerCount(ctx.organizationId)) <= 1) {
    throw new ValidationError('An organization needs at least one owner. Make someone else an owner first.');
  }
  const updated = await prisma.membership.update({ where: { id: membership.id }, data: { role: input.role } });
  await audit(prisma, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    action: 'member.role_changed',
    targetType: 'Membership',
    targetId: membership.id,
    metadata: { from: membership.role, to: input.role, memberUserId: membership.userId },
  });
  return updated;
}

/** Removes a member. Anyone may leave; removing someone else needs Admin (Owner for owners). */
export async function removeMember(ctx: TenantContext, membershipId: string): Promise<{ leftSelf: boolean }> {
  const membership = found(
    await prisma.membership.findFirst({ where: scoped(ctx, { id: membershipId }), include: { user: { select: { email: true, defaultOrganizationId: true } } } }),
    'Member not found',
  );
  const self = membership.userId === ctx.userId;
  if (!self) requireRole(ctx, 'ADMIN');
  if (membership.role === 'OWNER' && !self && ctx.role !== 'OWNER') throw new ForbiddenError('Only an owner can remove another owner.');
  if (membership.role === 'OWNER' && (await ownerCount(ctx.organizationId)) <= 1) {
    throw new ValidationError(
      self
        ? 'You are the only owner. Make someone else an owner before you leave.'
        : 'An organization needs at least one owner.',
    );
  }
  await prisma.$transaction(async (tx) => {
    await tx.membership.delete({ where: { id: membership.id } });
    if (membership.user.defaultOrganizationId === ctx.organizationId) {
      await tx.user.update({ where: { id: membership.userId }, data: { defaultOrganizationId: null } });
    }
    await audit(tx, {
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      action: self ? 'member.left' : 'member.removed',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { email: membership.user.email, role: membership.role },
    });
  });
  return { leftSelf: self };
}
