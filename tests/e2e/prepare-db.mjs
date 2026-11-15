// Recreate the e2e database from scratch: migrate + base seed (clean install, §20.9).
import { execSync } from 'node:child_process';
const url = process.env.E2E_DATABASE_URL;
if (!url || !/forza_e2e/.test(url)) throw new Error('E2E_DATABASE_URL must point at a database named forza_e2e');
const u = new URL(url);
const db = u.pathname.slice(1);
u.pathname = '/postgres';
u.search = '';
const admin = process.env.TEST_ADMIN_URL ?? u.toString();
execSync(`psql "${admin}" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS ${db} WITH (FORCE)" -c "CREATE DATABASE ${db}"`, { stdio: 'inherit' });
const env = { ...process.env, DATABASE_URL: url };
execSync('npx prisma migrate deploy', { stdio: 'inherit', env });
execSync('npx tsx prisma/seed.ts', { stdio: 'inherit', env });
