import type { AllocationMethod, Currency, Prisma } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requirePermission, hasField, type Actor } from './actor';
import { allocate, checkContainerNo, normalizeContainerNo, daysUntilArrival } from '@/domain/order-calc';
import { convert, dec, round2, type Dec } from '@/domain/money';
import { fromDbDate, toDbDate, todayTripoli, type IsoDate } from '@/domain/dates';
import { resolveRate, assertBusinessDate } from './settings.service';
import { syncContainerAllocation, syncContainerCost } from './ledger/projections';

export interface ContainerInput {
  containerNo: string;
  bookingNo?: string | null;
  shippingLineSupplierId?: string | null;
  portOfLoadingId?: string | null;
  portOfArrivalId?: string | null;
  etd?: IsoDate | null;
  eta?: IsoDate | null;
  statusId: string;
  totalShippingCost: string;
  currency: Currency;
  exchangeRate?: string | null;
  costBusinessDate?: IsoDate | null;
  allocationMethod: AllocationMethod;
  notes?: string | null;
  manualShares?: Record<string, string>; // orderId → USD share (MANUAL)
  version?: number;
}

/**
 * Re-allocate the container's shipping cost and container-level company fines across its active cars,
 * update each car's P / fine share, and re-post the allocation. Runs inside the caller's transaction.
 */
export async function reallocateContainer(tx: Tx, actor: Actor | null, containerId: string, opts: { manualShares?: Record<string, string> } = {}): Promise<{ revertedManual: boolean }> {
  const c = await tx.container.findUniqueOrThrow({ where: { id: containerId } });
  const orders = await tx.order.findMany({ where: { containerId, deletedAt: null }, select: { id: true, orderNo: true, nUsTotal: true } });
  const existing = await tx.containerAllocation.findMany({ where: { containerId } });
  let method = c.allocationMethod;
  let revertedManual = false;
  if (method === 'MANUAL') {
    const shares = opts.manualShares ?? Object.fromEntries(existing.filter((e) => e.manualAmount !== null).map((e) => [e.orderId, e.manualAmount!.toString()]));
    const sameSet = orders.length > 0 && orders.every((o) => shares[o.id] !== undefined) && Object.keys(shares).every((k) => orders.some((o) => o.id === k));
    const total = orders.length ? round2(Object.values(shares).reduce((s, v) => s.plus(dec(v)), dec(0))) : dec(0);
    if (!sameSet || !total.eq(round2(c.amountUsd))) {
      if (opts.manualShares) throw new AppError('MANUAL_MISMATCH', `مجموع الحصص اليدوية (${total.toFixed(2)}) يجب أن يساوي تكلفة الحاوية (${round2(c.amountUsd).toFixed(2)}) ويشمل كل السيارات.`, 422);
      method = 'EQUAL'; // D-16: membership changed → back to equal split with a warning
      revertedManual = true;
      await tx.container.update({ where: { id: containerId }, data: { allocationMethod: 'EQUAL' } });
    } else {
      for (const o of orders) await upsertAlloc(tx, containerId, o.id, { manualAmount: shares[o.id]! });
    }
  }
  const shippingShares = allocate(c.deletedAt ? 0 : c.amountUsd, orders.map((o) => ({ orderId: o.id, orderNo: o.orderNo, basis: o.nUsTotal, manual: method === 'MANUAL' ? (opts.manualShares?.[o.id] ?? existing.find((e) => e.orderId === o.id)?.manualAmount ?? 0) : null })), method);
  // container-level company fines → equal split (D-19)
  const fines = await tx.fine.findMany({ where: { containerId, orderId: null, deletedAt: null, status: { not: 'WAIVED' }, chargedTo: 'COMPANY' } });
  const fineShares = new Map<string, Map<string, Dec>>();
  const fineTotals = new Map<string, Dec>();
  for (const f of fines) {
    const m = allocate(f.amountUsd, orders.map((o) => ({ orderId: o.id, orderNo: o.orderNo, basis: 0 })), 'EQUAL');
    fineShares.set(f.id, m);
    for (const [oid, v] of m) fineTotals.set(oid, (fineTotals.get(oid) ?? dec(0)).plus(v));
  }
  // remove allocations of cars no longer in the container
  const keep = new Set(orders.map((o) => o.id));
  const removed = existing.filter((e) => !keep.has(e.orderId));
  if (removed.length) await tx.containerAllocation.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } });
  for (const o of orders) {
    await upsertAlloc(tx, containerId, o.id, { amountUsd: (shippingShares.get(o.id) ?? dec(0)).toFixed(4), finesUsd: (fineTotals.get(o.id) ?? dec(0)).toFixed(4), basisValue: dec(o.nUsTotal).toFixed(4) });
  }
  await tx.container.update({ where: { id: containerId }, data: { carCount: orders.length } });
  await syncContainerAllocation(tx, actor, containerId, fineShares);
  // refresh affected orders' cached P / fines / totals
  const { recalcOrder } = await import('./orders.service');
  for (const o of orders) await recalcOrder(tx, actor, o.id, { skipContainer: true });
  for (const r of removed) await recalcOrder(tx, actor, r.orderId, { skipContainer: true });
  return { revertedManual };
}

async function upsertAlloc(tx: Tx, containerId: string, orderId: string, data: { amountUsd?: string; finesUsd?: string; basisValue?: string; manualAmount?: string }) {
  const cur = await tx.containerAllocation.findUnique({ where: { orderId } });
  if (cur && cur.containerId !== containerId) await tx.containerAllocation.delete({ where: { id: cur.id } });
  if (!cur || cur.containerId !== containerId) {
    await tx.containerAllocation.create({ data: { id: newId(), containerId, orderId, amountUsd: data.amountUsd ?? '0', finesUsd: data.finesUsd ?? '0', basisValue: data.basisValue ?? '0', manualAmount: data.manualAmount ?? null } });
  } else {
    await tx.containerAllocation.update({ where: { id: cur.id }, data: { ...data, computedAt: new Date() } });
  }
}

async function validate(tx: Tx, input: ContainerInput, id?: string) {
  const no = normalizeContainerNo(input.containerNo);
  const chk = checkContainerNo(no);
  if (!chk.ok) throw Errors.validation(chk.error!);
  const dup = await tx.container.findFirst({ where: { containerNo: no, deletedAt: null, NOT: id ? { id } : undefined } });
  if (dup) throw Errors.validation(`رقم الحاوية ${no} مسجل مسبقاً.`);
  const status = await tx.lookupItem.findFirst({ where: { id: input.statusId, listType: 'CONTAINER_STATUS' } });
  if (!status) throw Errors.validation('حالة الحاوية غير صالحة.');
  if (dec(input.totalShippingCost).gt(0) && !input.shippingLineSupplierId) throw Errors.validation('اختر خط الملاحة (المورد) لتسجيل تكلفة الشحن عليه.');
  if (input.shippingLineSupplierId) {
    const s = await tx.supplier.findUnique({ where: { id: input.shippingLineSupplierId } });
    if (!s || s.supplierType !== 'SHIPPING_LINE') throw Errors.validation('خط الملاحة غير صالح.');
  }
  if (input.etd && input.eta && input.eta < input.etd) throw Errors.validation('تاريخ الوصول المتوقع قبل تاريخ المغادرة.');
  return { no, warning: chk.warning ?? null, status };
}

export async function createContainer(actor: Actor, input: ContainerInput) {
  requirePermission(actor, 'CONTAINERS', 'create');
  const costDate = input.costBusinessDate ?? todayTripoli();
  assertBusinessDate(actor, costDate, 'تاريخ تسجيل التكلفة');
  return prisma.$transaction(async (tx) => {
    const v = await validate(tx, input);
    const rate = await resolveRate(actor, costDate, input.exchangeRate, tx);
    const cv = convert(input.totalShippingCost || '0', input.currency, rate);
    const c = await tx.container.create({
      data: {
        id: newId(), containerNo: v.no, bookingNo: input.bookingNo ?? null, shippingLineSupplierId: input.shippingLineSupplierId ?? null,
        portOfLoadingId: input.portOfLoadingId ?? null, portOfArrivalId: input.portOfArrivalId ?? null, etd: input.etd ? toDbDate(input.etd) : null, eta: input.eta ? toDbDate(input.eta) : null,
        statusId: input.statusId, totalShippingCost: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate, amountUsd: cv.amountUsd.toFixed(4), amountLyd: cv.amountLyd.toFixed(4),
        costBusinessDate: toDbDate(costDate), allocationMethod: input.allocationMethod === 'MANUAL' ? 'EQUAL' : input.allocationMethod, notes: input.notes ?? null, createdById: actor.userId,
      },
    });
    await syncContainerCost(tx, actor, c.id);
    await audit(tx, actor, { action: 'CREATE', module: 'CONTAINERS', entityType: 'Container', entityId: c.id, descriptionAr: `إنشاء الحاوية ${c.containerNo}`, after: c });
    return { container: c, warning: v.warning };
  });
}

export async function updateContainer(actor: Actor, id: string, input: ContainerInput) {
  requirePermission(actor, 'CONTAINERS', 'edit');
  return prisma.$transaction(async (tx) => {
    const before = await tx.container.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw Errors.notFound('الحاوية');
    const v = await validate(tx, input, id);
    const costDate = input.costBusinessDate ?? fromDbDate(before.costBusinessDate) ?? todayTripoli();
    if (costDate !== fromDbDate(before.costBusinessDate)) assertBusinessDate(actor, costDate, 'تاريخ تسجيل التكلفة');
    const costChanged = !dec(input.totalShippingCost || 0).eq(dec(before.totalShippingCost)) || input.currency !== before.currency || (input.exchangeRate && !dec(input.exchangeRate).eq(dec(before.exchangeRate)));
    const rate = costChanged || costDate !== fromDbDate(before.costBusinessDate) ? await resolveRate(actor, costDate, input.exchangeRate, tx) : before.exchangeRate.toString();
    const cv = convert(input.totalShippingCost || '0', input.currency, rate);
    const r = await tx.container.updateMany({
      where: { id, version: input.version ?? -1 },
      data: {
        containerNo: v.no, bookingNo: input.bookingNo ?? null, shippingLineSupplierId: input.shippingLineSupplierId ?? null, portOfLoadingId: input.portOfLoadingId ?? null,
        portOfArrivalId: input.portOfArrivalId ?? null, etd: input.etd ? toDbDate(input.etd) : null, eta: input.eta ? toDbDate(input.eta) : null,
        totalShippingCost: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate, amountUsd: cv.amountUsd.toFixed(4), amountLyd: cv.amountLyd.toFixed(4),
        costBusinessDate: toDbDate(costDate), allocationMethod: input.allocationMethod, notes: input.notes ?? null, version: { increment: 1 }, updatedById: actor.userId,
      },
    });
    if (!r.count) throw Errors.conflict();
    await syncContainerCost(tx, actor, id);
    const { revertedManual } = await reallocateContainer(tx, actor, id, { manualShares: input.allocationMethod === 'MANUAL' ? input.manualShares : undefined });
    const after = await tx.container.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: 'UPDATE', module: 'CONTAINERS', entityType: 'Container', entityId: id, descriptionAr: `تعديل الحاوية ${after.containerNo}`, before, after });
    // status change → cascade is offered separately (changeContainerStatus)
    if (input.statusId !== before.statusId) {
      await tx.container.update({ where: { id }, data: { statusId: input.statusId } });
    }
    return { container: after, warning: v.warning, revertedManual };
  });
}

export async function getContainer(actor: Actor, id: string) {
  requirePermission(actor, 'CONTAINERS', 'view');
  const c = await prisma.container.findUnique({
    where: { id },
    include: { shippingLine: true, allocations: true, orders: { where: { deletedAt: null }, include: { status: true, customer: { select: { id: true, name: true } } }, orderBy: { orderNo: 'asc' } }, fines: { where: { deletedAt: null } } },
  });
  if (!c || c.deletedAt) throw Errors.notFound('الحاوية');
  return redactContainer(actor, c);
}

export function redactContainer<T extends Record<string, unknown>>(actor: Actor, c: T): T {
  if (hasField(actor, 'cost.view') || hasField(actor, 'supplier_price.view')) return c;
  const out = { ...c } as Record<string, unknown>;
  for (const k of ['totalShippingCost', 'amountUsd', 'amountLyd', 'exchangeRate', 'allocations']) out[k] = null;
  if (Array.isArray(out.fines)) out.fines = (out.fines as Array<Record<string, unknown>>).filter((f) => f.chargedTo === 'CUSTOMER');
  return out as T;
}

export interface ContainerListFilter { q?: string; statusId?: string; arrivingWithin?: number; page?: number; pageSize?: number; sort?: string; dir?: 'asc' | 'desc' }

export async function listContainers(actor: Actor, f: ContainerListFilter) {
  requirePermission(actor, 'CONTAINERS', 'view');
  const today = todayTripoli();
  const where: Prisma.ContainerWhereInput = {
    deletedAt: null,
    ...(f.statusId ? { statusId: f.statusId } : {}),
    ...(f.q ? { OR: [{ containerNo: { contains: f.q.toUpperCase() } }, { bookingNo: { contains: f.q, mode: 'insensitive' } }] } : {}),
    ...(f.arrivingWithin !== undefined ? { eta: { gte: toDbDate(today), lte: toDbDate(addDays(today, f.arrivingWithin)) } } : {}),
  };
  const pageSize = Math.min(f.pageSize ?? 50, 200);
  const page = Math.max(f.page ?? 1, 1);
  const sortable: Record<string, string> = { containerNo: 'containerNo', eta: 'eta', etd: 'etd', carCount: 'carCount', createdAt: 'createdAt' };
  const sortKey = sortable[f.sort ?? ''] ?? 'createdAt';
  const [rows, total] = await Promise.all([
    prisma.container.findMany({ where, include: { shippingLine: { select: { name: true } } }, orderBy: { [sortKey]: f.dir ?? 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.container.count({ where }),
  ]);
  return { rows: rows.map((r) => ({ ...redactContainer(actor, r), daysUntilArrival: daysUntilArrival(fromDbDate(r.eta), today), shareUsd: r.carCount > 0 && (hasField(actor, 'cost.view') || hasField(actor, 'supplier_price.view')) ? round2(dec(r.amountUsd).div(r.carCount)).toFixed(2) : null })), total, page, pageSize };
}

function addDays(d: IsoDate, n: number) {
  const x = toDbDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
