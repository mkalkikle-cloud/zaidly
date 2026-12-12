import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

/**
 * Zero-config hosting (D-48). On Vercel nothing secret has to be typed into the dashboard:
 * - APP_URL defaults to the project's production address;
 * - SESSION_SECRET / ENCRYPTION_KEY, when not set, are generated once and kept in `system_values`
 *   so every server instance and every deployment uses the same values.
 * Values set in the environment always win (VPS installs keep theirs in .env).
 */
const GENERATED: Record<string, () => string> = {
  SESSION_SECRET: () => randomBytes(48).toString('base64'),
  ENCRYPTION_KEY: () => randomBytes(32).toString('base64'),
};

export async function ensureRuntimeConfig(db: PrismaClient): Promise<void> {
  if (!process.env.APP_URL && process.env.VERCEL_PROJECT_PRODUCTION_URL) process.env.APP_URL = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  for (const [name, generate] of Object.entries(GENERATED)) {
    if (process.env[name]) continue;
    await db.systemValue.createMany({ data: [{ name, value: generate() }], skipDuplicates: true });
    process.env[name] = (await db.systemValue.findUniqueOrThrow({ where: { name } })).value;
  }
}
