// Tenant scoping. Every query for tenant data goes through a TenantContext so the
// organizationId filter can't be forgotten. Personas and journey templates with
// organizationId = null are built-ins visible to every organization.
import type { Role } from './generated/prisma/enums';

export interface TenantContext {
  organizationId: string;
  userId: string | null;
  role: Role;
}

export class NotFoundError extends Error {
  readonly status = 404;
  constructor(what = 'Not found') {
    super(what);
    this.name = 'NotFoundError';
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message = 'You do not have permission to do that.') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class ValidationError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class UnavailableError extends Error {
  readonly status = 503;
  constructor(message: string) {
    super(message);
    this.name = 'UnavailableError';
  }
}

/** HTTP status for the errors above (500 for anything else). */
export function errorStatus(err: unknown): number {
  const status = (err as { status?: unknown })?.status;
  return typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
}

export class LimitError extends Error {
  readonly status = 402;
  constructor(
    message: string,
    readonly upgradeTo?: string,
  ) {
    super(message);
    this.name = 'LimitError';
  }
}

/** where-clause for rows owned by the organization. */
export function scoped<const T extends object>(ctx: Pick<TenantContext, 'organizationId'>, where?: T): T & { organizationId: string } {
  return { ...(where ?? ({} as T)), organizationId: ctx.organizationId };
}

/** where-clause for rows that are either built in (organizationId null) or owned by the organization. */
export function scopedOrBuiltIn<const T extends object>(
  ctx: Pick<TenantContext, 'organizationId'>,
  where?: T,
): T & { OR: { organizationId: string | null }[] } {
  return { ...(where ?? ({} as T)), OR: [{ organizationId: ctx.organizationId }, { organizationId: null }] };
}

/** Throws NotFoundError when a row is missing (or belongs to another organization). */
export function found<T>(row: T | null | undefined, what = 'Not found'): T {
  if (!row) throw new NotFoundError(what);
  return row;
}

const ROLE_RANK: Record<Role, number> = { OWNER: 0, ADMIN: 1, MEMBER: 2 };

export function hasRole(ctx: Pick<TenantContext, 'role'>, minimum: Role): boolean {
  return ROLE_RANK[ctx.role] <= ROLE_RANK[minimum];
}

export function requireRole(ctx: Pick<TenantContext, 'role'>, minimum: Role): void {
  if (!hasRole(ctx, minimum)) {
    throw new ForbiddenError(minimum === 'OWNER' ? 'Only the owner can do that.' : 'Only owners and admins can do that.');
  }
}
