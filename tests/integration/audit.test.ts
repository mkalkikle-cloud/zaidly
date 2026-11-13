import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeSuperAdmin } from '../helpers/actors';
import { prisma } from '@/lib/db';
import { audit, diffObjects } from '@/services/audit.service';
import { searchAudit } from '@/services/audit-query.service';

describe('audit log', () => {
  beforeAll(freshDatabase);
  it('stores before/after diff, user, ip, device', async () => {
    const sa = await makeSuperAdmin();
    await audit(prisma, sa, { action: 'UPDATE', module: 'ORDERS', entityType: 'Order', entityId: 'x1', descriptionAr: 'تعديل', before: { a: 1, b: 'x', updatedAt: 1 }, after: { a: 2, b: 'x', updatedAt: 2 } });
    const row = await prisma.auditLog.findFirstOrThrow({ where: { entityId: 'x1' } });
    expect(row.diff).toEqual({ a: { from: 1, to: 2 } });
    expect(row.ip).toBe('127.0.0.1');
    expect(row.userAgent).toBe('vitest');
    expect(row.userId).toBe(sa.userId);
    const r = await searchAudit(sa, { entityId: 'x1' });
    expect(r.total).toBe(1);
  });
  it('never logs password hashes', () => {
    expect(diffObjects({ passwordHash: 'a' }, { passwordHash: 'b' })).toBeNull();
  });
  it('cannot be edited or deleted, even via raw SQL', async () => {
    await expect(prisma.$executeRawUnsafe('DELETE FROM audit_logs')).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe('TRUNCATE audit_logs')).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe(`UPDATE audit_logs SET action='X'`)).rejects.toThrow(/append-only/);
  });
});
