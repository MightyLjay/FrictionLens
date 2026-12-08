// Small helpers shared by the services.
import type { Prisma } from '../generated/prisma/client';
import { prisma, type TxClient } from '../index';

export type Db = typeof prisma | TxClient;

/** Serializes work on one key (a site, a batch) across processes for the rest of the transaction. */
export async function advisoryLock(tx: TxClient, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

export interface AuditInput {
  organizationId: string;
  userId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Prisma.InputJsonValue;
}

/** Appends an audit log entry. */
export async function audit(db: Db, input: AuditInput): Promise<void> {
  await db.auditLog.create({
    data: {
      organizationId: input.organizationId,
      userId: input.userId ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      metadata: input.metadata ?? {},
    },
  });
}
