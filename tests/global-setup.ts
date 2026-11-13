import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

/**
 * Build a migrated + seeded TEMPLATE database once; every test file clones it (fast, isolated).
 */
export default async function setup() {
  const admin = process.env.TEST_ADMIN_URL ?? 'postgresql://postgres@localhost:5432/postgres';
  const tplUrl = admin.replace(/\/postgres(\?|$)/, '/forza_tpl$1');
  const run = (sql: string) => execSync(`psql "${admin}" -v ON_ERROR_STOP=1 -qc "${sql}"`, { stdio: 'pipe' });
  run('DROP DATABASE IF EXISTS forza_tpl WITH (FORCE)');
  run('CREATE DATABASE forza_tpl');
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: tplUrl }, stdio: 'pipe' });
  const { seedBase } = await import('../src/services/seed.service');
  const p = new PrismaClient({ datasources: { db: { url: tplUrl } } });
  await seedBase(p);
  await p.$disconnect();
}
