import type { Prisma, StatusCategory } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requirePermission, type Actor } from './actor';
import { redactOrder } from './orders.service';
import { toDbDate, todayTripoli, type IsoDate } from '@/domain/dates';
import { normalizeVin } from '@/domain/order-calc';

export interface OrderFilter {
  tab?: StatusCategory | 'ALL';
  q?: string;
  customerId?: string;
  containerId?: string;
  auctionId?: string;
  makeId?: string;
  modelYear?: number;
  portId?: string;
  from?: IsoDate;
  to?: IsoDate;
  hasBalance?: boolean;
  unpaidFines?: boolean;
  overdueAuction?: boolean;
  statusId?: string;
  page?: number;
  pageSize?: number;
  sort?: string;
  dir?: 'asc' | 'desc';
}

export function orderWhere(f: OrderFilter): Prisma.OrderWhereInput {
  const and: Prisma.OrderWhereInput[] = [{ deletedAt: null }];
  if (f.tab && f.tab !== 'ALL') and.push({ status: { category: f.tab } });
  if (f.statusId) and.push({ statusId: f.statusId });
  if (f.customerId) and.push({ customerId: f.customerId });
  if (f.containerId) and.push({ containerId: f.containerId });
  if (f.auctionId) and.push({ auctionId: f.auctionId });
  if (f.makeId) and.push({ makeId: f.makeId });
  if (f.modelYear) and.push({ modelYear: f.modelYear });
  if (f.portId) and.push({ OR: [{ portOfArrivalId: f.portId }, { container: { portOfLoadingId: f.portId } }] });
  if (f.from) and.push({ purchaseDate: { gte: toDbDate(f.from) } });
  if (f.to) and.push({ purchaseDate: { lte: toDbDate(f.to) } });
  if (f.hasBalance) and.push({ acRemaining: { gt: 0 }, salePrice: { gt: 0 } });
  if (f.unpaidFines) and.push({ fines: { some: { deletedAt: null, status: 'PENDING' } } });
  if (f.overdueAuction) and.push({ status: { systemKey: 'AWAITING_AUCTION_PAYMENT' }, adAuctionDeadline: { lt: toDbDate(todayTripoli()) } });
  if (f.q) {
    const q = f.q.trim();
    const up = normalizeVin(q);
    and.push({
      OR: [
        { vin: up },
        ...(up.length >= 4 && up.length <= 8 ? [{ vin: { endsWith: up } }] : []),
        { lotNo: { contains: q } },
        { orderNo: { contains: up } },
        { container: { containerNo: { contains: up } } },
        { customer: { name: { contains: q, mode: 'insensitive' } } },
        { customer: { phone1: { contains: q.replace(/\D/g, '') || q } } },
        { customer: { phone2: { contains: q.replace(/\D/g, '') || q } } },
        { modelText: { contains: q, mode: 'insensitive' } },
      ],
    });
  }
  return { AND: and };
}

const SORTS: Record<string, string> = { orderNo: 'orderNo', purchaseDate: 'purchaseDate', vin: 'vin', modelYear: 'modelYear', vTotalCost: 'vTotalCost', salePrice: 'salePrice', acRemaining: 'acRemaining', adAuctionDeadline: 'adAuctionDeadline', createdAt: 'createdAt' };

export async function listOrders(actor: Actor, f: OrderFilter) {
  requirePermission(actor, 'ORDERS', 'view');
  const where = orderWhere(f);
  const pageSize = Math.min(f.pageSize ?? 50, 500);
  const page = Math.max(f.page ?? 1, 1);
  const sortKey = SORTS[f.sort ?? ''] ?? 'createdAt';
  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      where, orderBy: { [sortKey]: f.dir ?? 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
      include: { status: { select: { nameAr: true, category: true, systemKey: true } }, customer: { select: { id: true, name: true, phone1: true } }, container: { select: { id: true, containerNo: true } } },
    }),
    prisma.order.count({ where }),
  ]);
  return { rows: rows.map((r) => redactOrder(actor, r)), total, page, pageSize };
}

/** Live counts for every category tab (filters other than the tab still apply). */
export async function tabCounts(actor: Actor, f: OrderFilter) {
  requirePermission(actor, 'ORDERS', 'view');
  const where = orderWhere({ ...f, tab: 'ALL' });
  const groups = await prisma.order.groupBy({ by: ['statusId'], where, _count: { _all: true } });
  const statuses = await prisma.carStatus.findMany({ select: { id: true, category: true } });
  const cat = Object.fromEntries(statuses.map((s) => [s.id, s.category]));
  const out: Record<string, number> = { ALL: 0 };
  for (const g of groups) {
    const c = cat[g.statusId]!;
    out[c] = (out[c] ?? 0) + g._count._all;
    out.ALL! += g._count._all;
  }
  return out;
}
