/**
 * Base seed — idempotent. Creates ONLY reference data (no business data):
 * chart of accounts, cash boxes, lists, statuses, suppliers master list, roles, settings, rate.
 * The Super Admin is created by the setup wizard on first launch.
 */
import { existsSync } from 'node:fs';
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
import { PrismaClient } from '@prisma/client';
import { seedBase } from '../src/services/seed.service';

const prisma = new PrismaClient();
seedBase(prisma)
  .then((r) => console.info('Seed complete:', r))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
