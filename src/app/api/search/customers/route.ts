import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/services/actor';

export const GET = route({ schema: z.object({ q: z.string().max(60).optional() }) }, async ({ actor, input }) => {
  requirePermission(actor, 'CUSTOMERS', 'view');
  const q = (input.q ?? '').trim();
  const digits = q.replace(/\D/g, '');
  const rows = await prisma.customer.findMany({
    where: { deletedAt: null, mergedIntoId: null, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { customerCode: { contains: q.toUpperCase() } }, ...(digits.length >= 3 ? [{ phone1: { contains: digits } }, { phone2: { contains: digits } }] : [])] } : {}) },
    orderBy: { name: 'asc' }, take: 20, select: { id: true, name: true, customerCode: true, phone1: true, isBlocked: true },
  });
  return rows.map((r) => ({ id: r.id, label: r.name + (r.isBlocked ? ' (محظور)' : ''), sub: `${r.customerCode} ${r.phone1 ?? ''}` }));
});
