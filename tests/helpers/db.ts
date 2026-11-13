import { execSync } from 'node:child_process';

const admin = process.env.TEST_ADMIN_URL ?? 'postgresql://postgres@localhost:5432/postgres';

/** Recreate forza_test from the seeded template. Call in beforeAll BEFORE importing the prisma client usage. */
export async function freshDatabase(): Promise<void> {
  const { prisma } = await import('@/lib/db');
  await prisma.$disconnect();
  execSync(`psql "${admin}" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS forza_test WITH (FORCE)" -c "CREATE DATABASE forza_test TEMPLATE forza_tpl"`, { stdio: 'pipe' });
}
