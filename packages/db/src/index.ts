import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

export * from './generated/prisma/client';
export * from './tenant';
export * from './json';

const DEFAULT_URL = 'postgresql://frictionlens:frictionlens@localhost:5432/frictionlens';

function createClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL || DEFAULT_URL,
    max: Number(process.env.DATABASE_POOL_SIZE || 10),
  });
  return new PrismaClient({
    adapter,
    log: process.env.PRISMA_LOG_QUERIES === '1' ? ['query', 'warn', 'error'] : ['warn', 'error'],
  });
}

const globalForPrisma = globalThis as unknown as { __flPrisma?: PrismaClient };

/** Shared Prisma client. Reused across hot reloads in development. */
export const prisma: PrismaClient = globalForPrisma.__flPrisma ?? createClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.__flPrisma = prisma;

export type DbClient = PrismaClient;
export type TxClient = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];
