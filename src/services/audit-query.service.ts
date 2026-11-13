import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireCapability, requirePermission, type Actor } from './actor';
import { toDbDate, addDays, type IsoDate } from '@/domain/dates';
import { audit } from './audit.service';

export interface AuditFilter {
  userId?: string;
  module?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  from?: IsoDate;
  to?: IsoDate;
  q?: string;
  page?: number;
  pageSize?: number;
}

function where(f: AuditFilter): Prisma.AuditLogWhereInput {
  return {
    ...(f.userId ? { userId: f.userId } : {}),
    ...(f.module ? { module: f.module } : {}),
    ...(f.action ? { action: f.action } : {}),
    ...(f.entityType ? { entityType: f.entityType } : {}),
    ...(f.entityId ? { entityId: f.entityId } : {}),
    ...(f.from || f.to
      ? { at: { ...(f.from ? { gte: new Date(`${f.from}T00:00:00+02:00`) } : {}), ...(f.to ? { lt: new Date(`${addDays(f.to, 1)}T00:00:00+02:00`) } : {}) } }
      : {}),
    ...(f.q ? { descriptionAr: { contains: f.q, mode: 'insensitive' } } : {}),
  };
}

/** Full audit log: admin-only capability (prompt §4). */
export async function searchAudit(actor: Actor, f: AuditFilter) {
  requireCapability(actor, 'audit.view_full');
  const pageSize = Math.min(f.pageSize ?? 50, 500);
  const page = Math.max(f.page ?? 1, 1);
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where: where(f), orderBy: { id: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.auditLog.count({ where: where(f) }),
  ]);
  return { items, total, page, pageSize };
}

/** History timeline of one entity — visible to anyone who can view that module. */
export async function entityTimeline(actor: Actor, module: Parameters<typeof requirePermission>[1], entityType: string, entityId: string) {
  requirePermission(actor, module, 'view');
  return prisma.auditLog.findMany({
    where: { entityType, entityId },
    orderBy: { id: 'asc' },
    select: { id: true, at: true, username: true, action: true, descriptionAr: true, diff: actor.isAdmin ? true : false },
  });
}

export async function exportAudit(actor: Actor, f: AuditFilter) {
  requireCapability(actor, 'audit.view_full');
  const items = await prisma.auditLog.findMany({ where: where(f), orderBy: { id: 'desc' }, take: 50000 });
  await audit(prisma, actor, { action: 'EXPORT', module: 'AUDIT', descriptionAr: `تصدير سجل العمليات (${items.length} سطر)` });
  return items;
}

export { toDbDate };
