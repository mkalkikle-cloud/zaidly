import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { __fcPrisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.__fcPrisma ?? new PrismaClient({ log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'] });

if (process.env.NODE_ENV !== 'production') globalForPrisma.__fcPrisma = prisma;

export type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];
