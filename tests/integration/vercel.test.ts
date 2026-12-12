import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { freshDatabase } from '../helpers/db';
import { prisma } from '@/lib/db';
import { DbStorage, storageDriver } from '@/services/storage';
import { createBackup } from '@/services/backup.service';
import { SYSTEM_ACTOR } from '@/services/actor';
import { GET as cron } from '@/app/api/internal/cron/route';
import { ensureRuntimeConfig } from '@/lib/runtime-config';
import { maybeRunScheduledJobs } from '@/services/jobs-runner';

// D-47: running on Vercel — files in PostgreSQL, cron route instead of the worker, backups via Neon.
describe('Vercel hosting', () => {
  beforeAll(async () => {
    await freshDatabase();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('picks the database driver on Vercel unless one is set explicitly', () => {
    vi.stubEnv('STORAGE_DRIVER', '');
    vi.stubEnv('VERCEL', '');
    expect(storageDriver()).toBe('local');
    vi.stubEnv('VERCEL', '1');
    expect(storageDriver()).toBe('db');
    vi.stubEnv('STORAGE_DRIVER', 's3');
    expect(storageDriver()).toBe('s3');
  });

  it('stores, overwrites, reads and deletes file bytes in PostgreSQL', async () => {
    const s = new DbStorage();
    const key = 'photos/2026/test.webp';
    expect(await s.exists(key)).toBe(false);
    await s.put(key, Buffer.from('first'), 'image/webp');
    await s.put(key, Buffer.from('second version'), 'image/webp');
    expect((await s.get(key)).toString()).toBe('second version');
    expect((await prisma.fileBlob.findUnique({ where: { key } }))?.size).toBe(14);
    await s.delete(key);
    expect(await s.exists(key)).toBe(false);
    await expect(s.get(key)).rejects.toThrow();
    await expect(s.put('../etc/passwd', Buffer.from('x'), 'text/plain')).rejects.toThrow('Invalid storage key');
  });

  it('keeps the cron route closed without the right secret and runs the jobs with it', async () => {
    const req = (auth?: string) => new NextRequest('http://localhost/api/internal/cron', { headers: auth ? { authorization: auth } : {} });
    vi.stubEnv('CRON_SECRET', '');
    expect((await cron(req('Bearer anything'))).status).toBe(404);
    vi.stubEnv('CRON_SECRET', 's3cret-value');
    expect((await cron(req())).status).toBe(404);
    expect((await cron(req('Bearer wrong-value!'))).status).toBe(404);
    const ok = await cron(req('Bearer s3cret-value'));
    expect(ok.status).toBe(200);
    expect((await ok.json()).ok).toBe(true);
  });

  it('refuses in-app backups on Vercel with a clear message', async () => {
    vi.stubEnv('VERCEL', '1');
    await expect(createBackup(SYSTEM_ACTOR, 'MANUAL')).rejects.toMatchObject({ code: 'BACKUP_UNAVAILABLE' });
  });

  it('generates missing secrets once, keeps them in the database and defaults APP_URL (D-48)', async () => {
    vi.stubEnv('SESSION_SECRET', '');
    vi.stubEnv('ENCRYPTION_KEY', '');
    vi.stubEnv('APP_URL', '');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'zaidly.vercel.app');
    await ensureRuntimeConfig(prisma);
    const first = { s: process.env.SESSION_SECRET!, k: process.env.ENCRYPTION_KEY! };
    expect(process.env.APP_URL).toBe('https://zaidly.vercel.app');
    expect(first.s.length).toBeGreaterThan(40);
    expect(Buffer.from(first.k, 'base64').length).toBe(32);
    // a second server instance reads the same values
    vi.stubEnv('SESSION_SECRET', '');
    vi.stubEnv('ENCRYPTION_KEY', '');
    await ensureRuntimeConfig(prisma);
    expect(process.env.SESSION_SECRET).toBe(first.s);
    expect(process.env.ENCRYPTION_KEY).toBe(first.k);
    // values from the environment always win
    vi.stubEnv('SESSION_SECRET', 'from-env');
    await ensureRuntimeConfig(prisma);
    expect(process.env.SESSION_SECRET).toBe('from-env');
  });

  it('runs the scheduled jobs at most once per 30 minutes', async () => {
    await prisma.systemValue.deleteMany({ where: { name: 'jobs.lastRun' } });
    const runs = await Promise.all([maybeRunScheduledJobs(), maybeRunScheduledJobs(), maybeRunScheduledJobs()]);
    expect(runs.filter(Boolean)).toHaveLength(1);
    expect(await maybeRunScheduledJobs()).toBe(false);
    await prisma.$executeRaw`UPDATE system_values SET updated_at = now() - interval '31 minutes' WHERE name = 'jobs.lastRun'`;
    expect(await maybeRunScheduledJobs()).toBe(true);
  });
});
