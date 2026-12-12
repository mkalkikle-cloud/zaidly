import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { freshDatabase } from '../helpers/db';
import { prisma } from '@/lib/db';
import { DbStorage, storageDriver } from '@/services/storage';
import { createBackup } from '@/services/backup.service';
import { SYSTEM_ACTOR } from '@/services/actor';
import { GET as cron } from '@/app/api/internal/cron/route';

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
});
