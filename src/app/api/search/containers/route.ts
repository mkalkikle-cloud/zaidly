import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/services/actor';

export const GET = route({ schema: z.object({ q: z.string().max(40).optional() }) }, async ({ actor, input }) => {
  requirePermission(actor, 'CONTAINERS', 'view');
  const q = (input.q ?? '').trim().toUpperCase();
  const rows = await prisma.container.findMany({ where: { deletedAt: null, ...(q ? { OR: [{ containerNo: { contains: q } }, { bookingNo: { contains: q } }] } : {}) }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, containerNo: true, carCount: true } });
  return rows.map((r) => ({ id: r.id, label: r.containerNo, sub: `${r.carCount} سيارة` }));
});
