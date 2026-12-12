import { prisma } from '@/lib/db';
import { ensureRuntimeConfig } from '@/lib/runtime-config';

if (process.env.DATABASE_URL) {
  await ensureRuntimeConfig(prisma).catch((e) => console.error('[startup] runtime config failed', e));
}
