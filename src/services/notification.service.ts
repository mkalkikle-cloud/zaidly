import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';

export interface NotifyInput {
  type: string;
  titleAr: string;
  bodyAr: string;
  entityType?: string;
  entityId?: string;
  /** same dedupeKey for the same user is created only once */
  dedupeKey?: string;
}

/** Notify every active admin (and super admin). */
export async function notifyAdmins(db: Tx | typeof prisma, n: NotifyInput): Promise<number> {
  const admins = await db.user.findMany({ where: { isActive: true, OR: [{ isSuperAdmin: true }, { role: { isAdmin: true } }] }, select: { id: true } });
  return notifyUsers(db, admins.map((a) => a.id), n);
}

/** Notify users holding a given permission (MODULE:action) + admins. */
export async function notifyPermission(db: Tx | typeof prisma, module: string, action: string, n: NotifyInput): Promise<number> {
  const users = await db.user.findMany({
    where: {
      isActive: true,
      OR: [{ isSuperAdmin: true }, { role: { isAdmin: true } }, { role: { permissions: { some: { module, action } } } }],
    },
    select: { id: true },
  });
  return notifyUsers(db, users.map((u) => u.id), n);
}

export async function notifyUsers(db: Tx | typeof prisma, userIds: string[], n: NotifyInput): Promise<number> {
  let created = 0;
  for (const userId of userIds) {
    if (n.dedupeKey) {
      const exists = await db.notification.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey: n.dedupeKey } } });
      if (exists) continue;
    }
    await db.notification.create({
      data: { id: newId(), userId, type: n.type, titleAr: n.titleAr, bodyAr: n.bodyAr, entityType: n.entityType ?? null, entityId: n.entityId ?? null, dedupeKey: n.dedupeKey ?? null },
    });
    created++;
  }
  return created;
}

export async function listNotifications(userId: string, limit = 30) {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, unread };
}

export async function markRead(userId: string, ids: string[] | 'all'): Promise<void> {
  await prisma.notification.updateMany({
    where: { userId, readAt: null, ...(ids === 'all' ? {} : { id: { in: ids } }) },
    data: { readAt: new Date() },
  });
}
