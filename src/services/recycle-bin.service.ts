import type { Prisma } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasCapability, requireAdmin, requireCapability, requirePermission, type Actor } from './actor';
import type { Module } from '@/domain/permissions';
import { toDbDate, type IsoDate, fromDbDate } from '@/domain/dates';
import { syncContainerCost, syncCostEntry, syncFine, syncPayment, syncSale, syncCustomsEstimate, syncOrderFx } from './ledger/projections';

type Handler = {
  module: Module;
  label: string;
  load: (tx: Tx, id: string) => Promise<Record<string, unknown> | null>;
  title: (e: Record<string, unknown>) => string;
  check?: (tx: Tx, id: string, opts: DeleteOpts) => Promise<void>;
  /** set/clear deletedAt and resync all dependent ledger projections & formulas */
  apply: (tx: Tx, actor: Actor, id: string, deleted: boolean, opts: DeleteOpts) => Promise<void>;
  purge: (tx: Tx, id: string) => Promise<void>;
};
export interface DeleteOpts { unlinkCars?: boolean }

const stamp = (actor: Actor, deleted: boolean, reason?: string) =>
  deleted ? { deletedAt: new Date(), deletedById: actor.userId, deleteReason: reason ?? null } : { deletedAt: null, deletedById: null, deleteReason: null };

async function recalc(tx: Tx, actor: Actor, orderIds: Array<string | null | undefined>) {
  const { recalcOrder } = await import('./orders.service');
  for (const id of new Set(orderIds.filter((x): x is string => !!x))) {
    const o = await tx.order.findUnique({ where: { id } });
    if (o && !o.deletedAt) await recalcOrder(tx, actor, id);
  }
}

async function resyncWholeOrder(tx: Tx, actor: Actor, orderId: string) {
  const costs = await tx.orderCostEntry.findMany({ where: { orderId }, select: { id: true } });
  for (const c of costs) await syncCostEntry(tx, actor, c.id);
  const fines = await tx.fine.findMany({ where: { orderId }, select: { id: true } });
  for (const f of fines) await syncFine(tx, actor, f.id);
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  if (o.containerId) {
    const { reallocateContainer } = await import('./containers.service');
    await reallocateContainer(tx, actor, o.containerId);
  }
  if (!o.deletedAt) await recalc(tx, actor, [orderId]);
  else {
    await syncCustomsEstimate(tx, actor, orderId);
    await syncSale(tx, actor, orderId);
    await syncOrderFx(tx, actor, orderId);
  }
}

const H: Record<string, Handler> = {
  Order: {
    module: 'ORDERS', label: 'طلبية',
    load: (tx, id) => tx.order.findUnique({ where: { id } }),
    title: (e) => `الطلبية ${e.orderNo} (VIN ${e.vin})`,
    check: async (tx, id) => {
      const pays = await tx.payment.count({ where: { deletedAt: null, OR: [{ orderId: id }, { allocations: { some: { orderId: id } } }] } });
      if (pays) throw new AppError('HAS_PAYMENTS', `لا يمكن حذف طلبية عليها ${pays} دفعة. احذف الدفعات أو انقلها أولاً.`, 409);
      const o = await tx.order.findUniqueOrThrow({ where: { id } });
      if (o.saleStatus === 'CONFIRMED') throw new AppError('SOLD', 'البيع مؤكد. ألغِ البيع أولاً.', 409);
    },
    apply: async (tx, actor, id, deleted, _o) => {
      if (!deleted) {
        const o = await tx.order.findUniqueOrThrow({ where: { id } });
        const dup = await tx.order.findFirst({ where: { vin: o.vin, vinActive: true, deletedAt: null, NOT: { id } } });
        if (dup && o.vinActive) throw new AppError('VIN_TAKEN', `رقم الشاصي مستخدم الآن في الطلبية ${dup.orderNo}.`, 409);
      }
      await tx.order.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      await resyncWholeOrder(tx, actor, id);
    },
    purge: async (tx, id) => {
      await tx.containerAllocation.deleteMany({ where: { orderId: id } });
      await tx.orderCostEntry.deleteMany({ where: { orderId: id } });
      await tx.statusHistory.deleteMany({ where: { orderId: id } });
      await tx.discount.deleteMany({ where: { orderId: id } });
      await tx.fine.deleteMany({ where: { orderId: id } });
      await tx.domesticShipment.deleteMany({ where: { orderId: id } });
      await tx.trackingView.deleteMany({ where: { orderId: id } });
      await tx.photo.deleteMany({ where: { ownerType: 'ORDER', ownerId: id } });
      await tx.order.delete({ where: { id } });
    },
  },
  Container: {
    module: 'CONTAINERS', label: 'حاوية',
    load: (tx, id) => tx.container.findUnique({ where: { id } }),
    title: (e) => `الحاوية ${e.containerNo}`,
    check: async (tx, id, opts) => {
      const cars = await tx.order.count({ where: { containerId: id, deletedAt: null } });
      if (cars && !opts.unlinkCars) throw new AppError('HAS_CARS', `الحاوية مرتبطة بـ ${cars} سيارة. هل تريد فك ارتباط السيارات ثم الحذف؟`, 409, { needsUnlink: true, cars });
    },
    apply: async (tx, actor, id, deleted, opts) => {
      if (deleted && opts.unlinkCars) {
        const cars = await tx.order.findMany({ where: { containerId: id }, select: { id: true } });
        await tx.order.updateMany({ where: { containerId: id }, data: { containerId: null } });
        await tx.containerAllocation.deleteMany({ where: { containerId: id } });
        await recalc(tx, actor, cars.map((c) => c.id));
      }
      await tx.container.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      await syncContainerCost(tx, actor, id);
      const fines = await tx.fine.findMany({ where: { containerId: id, orderId: null }, select: { id: true } });
      for (const f of fines) await syncFine(tx, actor, f.id);
      const { reallocateContainer } = await import('./containers.service');
      await reallocateContainer(tx, actor, id);
    },
    purge: async (tx, id) => {
      if (await tx.order.count({ where: { containerId: id } })) throw new AppError('HAS_CARS', 'فك ارتباط السيارات أولاً.', 409);
      await tx.fine.deleteMany({ where: { containerId: id, orderId: null } });
      await tx.photo.deleteMany({ where: { ownerType: 'CONTAINER', ownerId: id } });
      await tx.containerAllocation.deleteMany({ where: { containerId: id } });
      await tx.container.delete({ where: { id } });
    },
  },
  Payment: {
    module: 'PAYMENTS', label: 'دفعة',
    load: (tx, id) => tx.payment.findUnique({ where: { id }, include: { allocations: true } }),
    title: (e) => `الدفعة ${e.receiptNo}`,
    apply: async (tx, actor, id, deleted) => {
      const p = await tx.payment.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } }, include: { allocations: true } });
      await syncPayment(tx, actor, id);
      await recalc(tx, actor, [p.orderId, ...p.allocations.map((a) => a.orderId)]);
      await tx.issuedDocument.updateMany({ where: { entityType: 'Payment', entityId: id }, data: { status: deleted ? 'CANCELLED' : 'ACTIVE', cancelledReason: deleted ? 'حذف الدفعة' : null } });
    },
    purge: async (tx, id) => {
      await tx.paymentAllocation.deleteMany({ where: { paymentId: id } });
      await tx.payment.delete({ where: { id } });
    },
  },
  Expense: {
    module: 'EXPENSES', label: 'مصروف',
    load: (tx, id) => tx.expense.findUnique({ where: { id } }),
    title: (e) => `مصروف: ${e.description}`,
    apply: async (tx, actor, id, deleted) => {
      await tx.expense.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      const { syncExpense } = await import('./expenses.service');
      await syncExpense(tx, actor, id);
    },
    purge: async (tx, id) => { await tx.expense.delete({ where: { id } }); },
  },
  Fine: {
    module: 'FINES', label: 'غرامة',
    load: (tx, id) => tx.fine.findUnique({ where: { id } }),
    title: (e) => `غرامة ${e.amount} ${e.currency}`,
    apply: async (tx, actor, id, deleted) => {
      const f = await tx.fine.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      await syncFine(tx, actor, id);
      if (!f.orderId && f.containerId) { const { reallocateContainer } = await import('./containers.service'); await reallocateContainer(tx, actor, f.containerId); }
      await recalc(tx, actor, [f.orderId]);
    },
    purge: async (tx, id) => { await tx.fine.delete({ where: { id } }); },
  },
  Discount: {
    module: 'DISCOUNTS', label: 'خصم',
    load: (tx, id) => tx.discount.findUnique({ where: { id } }),
    title: (e) => `خصم ${e.amount}`,
    apply: async (tx, actor, id, deleted) => {
      const d = await tx.discount.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      await recalc(tx, actor, [d.orderId]);
    },
    purge: async (tx, id) => { await tx.discount.delete({ where: { id } }); },
  },
  OrderCostEntry: {
    module: 'ORDERS', label: 'بند تكلفة',
    load: (tx, id) => tx.orderCostEntry.findUnique({ where: { id } }),
    title: (e) => `بند تكلفة ${e.costType} ${e.amount} ${e.currency}`,
    apply: async (tx, actor, id, deleted) => {
      const c = await tx.orderCostEntry.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      await syncCostEntry(tx, actor, id);
      if (c.costType === 'CUSTOMS_ACTUAL' && deleted) {
        const left = await tx.orderCostEntry.count({ where: { orderId: c.orderId, costType: 'CUSTOMS_ACTUAL', deletedAt: null } });
        if (!left) await tx.order.update({ where: { id: c.orderId }, data: { customsMode: 'ESTIMATE' } });
      }
      if (c.costType === 'CUSTOMS_ACTUAL' && !deleted) await tx.order.update({ where: { id: c.orderId }, data: { customsMode: 'ACTUAL' } });
      await recalc(tx, actor, [c.orderId]);
    },
    purge: async (tx, id) => { await tx.orderCostEntry.delete({ where: { id } }); },
  },
  StatusHistory: {
    module: 'ORDERS', label: 'سجل حالة',
    load: (tx, id) => tx.statusHistory.findUnique({ where: { id } }),
    title: () => 'سجل حالة',
    check: async (tx, id) => {
      const h = await tx.statusHistory.findUniqueOrThrow({ where: { id } });
      if ((await tx.statusHistory.count({ where: { orderId: h.orderId, deletedAt: null } })) <= 1) throw Errors.validation('لا يمكن حذف آخر سجل حالة.');
    },
    apply: async (tx, actor, id, deleted) => {
      const h = await tx.statusHistory.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      const last = await tx.statusHistory.findFirst({ where: { orderId: h.orderId, deletedAt: null }, orderBy: [{ businessAt: 'desc' }, { createdAt: 'desc' }] });
      if (last) await tx.order.update({ where: { id: h.orderId }, data: { statusId: last.statusId } });
    },
    purge: async (tx, id) => { await tx.statusHistory.delete({ where: { id } }); },
  },
  Photo: {
    module: 'ORDERS', label: 'صورة',
    load: (tx, id) => tx.photo.findUnique({ where: { id } }),
    title: (e) => `صورة (${e.stage})`,
    apply: async (tx, actor, id, deleted) => {
      const p = await tx.photo.update({ where: { id }, data: { ...stamp(actor, deleted), isMain: deleted ? false : undefined, version: { increment: 1 } } });
      if (deleted && p.ownerType === 'ORDER') {
        const o = await tx.order.findUnique({ where: { id: p.ownerId } });
        if (o?.mainPhotoId === id) {
          const next = await tx.photo.findFirst({ where: { ownerType: 'ORDER', ownerId: p.ownerId, deletedAt: null }, orderBy: { sortOrder: 'asc' } });
          await tx.order.update({ where: { id: p.ownerId }, data: { mainPhotoId: next?.id ?? null } });
          if (next) await tx.photo.update({ where: { id: next.id }, data: { isMain: true } });
        }
      }
    },
    purge: async (tx, id) => {
      const p = await tx.photo.findUniqueOrThrow({ where: { id } });
      const { storage } = await import('./storage');
      await storage().delete(p.fileKey);
      await storage().delete(p.thumbKey);
      await tx.photo.delete({ where: { id } });
    },
  },
  Customer: {
    module: 'CUSTOMERS', label: 'عميل',
    load: (tx, id) => tx.customer.findUnique({ where: { id } }),
    title: (e) => `العميل ${e.name} (${e.customerCode})`,
    check: async (tx, id) => {
      const orders = await tx.order.count({ where: { customerId: id, deletedAt: null } });
      if (orders) throw new AppError('HAS_ORDERS', `لا يمكن حذف عميل له ${orders} طلبية. انقل الطلبيات لعميل آخر أو احذفها أولاً.`, 409);
      const pays = await tx.payment.count({ where: { customerId: id, deletedAt: null } });
      if (pays) throw new AppError('HAS_PAYMENTS', `لا يمكن حذف عميل له ${pays} دفعة.`, 409);
    },
    apply: async (tx, actor, id, deleted) => { await tx.customer.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } }); },
    purge: async (tx, id) => {
      if (await tx.order.count({ where: { customerId: id } })) throw new AppError('HAS_ORDERS', 'للعميل طلبيات (حتى المحذوفة). احذفها نهائياً أولاً.', 409);
      if (await tx.payment.count({ where: { customerId: id } })) throw new AppError('HAS_PAYMENTS', 'للعميل دفعات (حتى المحذوفة). احذفها نهائياً أولاً.', 409);
      await tx.customerAdjustment.deleteMany({ where: { customerId: id } });
      await tx.customer.delete({ where: { id } });
    },
  },
  SupplierPayment: {
    module: 'SUPPLIERS', label: 'دفعة مورد',
    load: (tx, id) => tx.supplierPayment.findUnique({ where: { id } }),
    title: (e) => `دفعة مورد ${e.amount} ${e.currency}`,
    apply: async (tx, actor, id, deleted) => {
      await tx.supplierPayment.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      const { syncSupplierPayment } = await import('./suppliers.service');
      await syncSupplierPayment(tx, actor, id);
    },
    purge: async (tx, id) => { await tx.supplierPayment.delete({ where: { id } }); },
  },
  CashTransfer: {
    module: 'TREASURY', label: 'تحويل',
    load: (tx, id) => tx.cashTransfer.findUnique({ where: { id } }),
    title: (e) => `تحويل ${e.fromAmount}`,
    apply: async (tx, actor, id, deleted) => {
      const t = await tx.cashTransfer.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      const { transferDocs } = await import('./treasury.service');
      const { syncSource } = await import('./accounting/engine');
      await syncSource(tx, actor, 'CASH_TRANSFER', id, await transferDocs(tx, t));
    },
    purge: async (tx, id) => { await tx.cashTransfer.delete({ where: { id } }); },
  },
  EmployeeTransaction: {
    module: 'EMPLOYEES', label: 'حركة موظف',
    load: (tx, id) => tx.employeeTransaction.findUnique({ where: { id } }),
    title: (e) => `حركة موظف ${e.kind} ${e.amount}`,
    check: async (tx, id) => {
      const t = await tx.employeeTransaction.findUniqueOrThrow({ where: { id } });
      if (t.payrollRunId) throw Errors.validation('الحركة جزء من كشف رواتب. احذف الكشف أولاً.');
    },
    apply: async (tx, actor, id, deleted) => {
      await tx.employeeTransaction.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      const { syncEmployeeTx } = await import('./employees.service');
      await syncEmployeeTx(tx, actor, id);
    },
    purge: async (tx, id) => { await tx.employeeTransaction.delete({ where: { id } }); },
  },
  PayrollRun: {
    module: 'EMPLOYEES', label: 'كشف رواتب',
    load: (tx, id) => tx.payrollRun.findUnique({ where: { id } }),
    title: (e) => `كشف رواتب ${e.periodMonth}/${e.periodYear}`,
    apply: async (tx, actor, id, deleted) => {
      await tx.payrollRun.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      const { syncPayroll, syncEmployeeTx } = await import('./employees.service');
      await syncPayroll(tx, actor, id);
      if (deleted) {
        const items = await tx.employeeTransaction.findMany({ where: { payrollRunId: id } });
        for (const it of items) { await tx.employeeTransaction.update({ where: { id: it.id }, data: { payrollRunId: null } }); await syncEmployeeTx(tx, actor, it.id); }
      }
    },
    purge: async (tx, id) => { await tx.payrollRun.delete({ where: { id } }); },
  },
  CustomerAdjustment: {
    module: 'CUSTOMERS', label: 'تسوية عميل',
    load: (tx, id) => tx.customerAdjustment.findUnique({ where: { id } }),
    title: (e) => `تسوية ${e.amount} ${e.currency}`,
    apply: async (tx, actor, id, deleted) => {
      await tx.customerAdjustment.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      const { syncAdjustment } = await import('./customers.service');
      await syncAdjustment(tx, actor, id);
    },
    purge: async (tx, id) => { await tx.customerAdjustment.delete({ where: { id } }); },
  },
  DomesticShipment: {
    module: 'ORDERS', label: 'شحن داخلي',
    load: (tx, id) => tx.domesticShipment.findUnique({ where: { id } }),
    title: (e) => `شحن داخلي إلى ${e.destinationText ?? ''}`,
    apply: async (tx, actor, id, deleted) => {
      const d = await tx.domesticShipment.update({ where: { id }, data: { ...stamp(actor, deleted), version: { increment: 1 } } });
      if (d.costEntryId) {
        await tx.orderCostEntry.update({ where: { id: d.costEntryId }, data: stamp(actor, deleted, 'حذف الشحن الداخلي') });
        await syncCostEntry(tx, actor, d.costEntryId);
      }
      await recalc(tx, actor, [d.orderId]);
    },
    purge: async (tx, id) => { await tx.domesticShipment.delete({ where: { id } }); },
  },
};

export const DELETABLE_TYPES = Object.keys(H);

export async function softDelete(actor: Actor, entityType: string, entityId: string, reason: string, opts: DeleteOpts = {}) {
  const h = H[entityType];
  if (!h) throw Errors.validation('نوع سجل غير مدعوم.');
  requirePermission(actor, h.module, 'delete');
  if (!reason || reason.trim().length < 3) throw Errors.validation('سبب الحذف مطلوب.');
  return prisma.$transaction(async (tx) => {
    const e = await h.load(tx, entityId);
    if (!e || e.deletedAt) throw Errors.notFound('السجل');
    if (h.check) await h.check(tx, entityId, opts);
    await h.apply(tx, actor, entityId, true, opts);
    const entry = await tx.recycleBinEntry.create({ data: { id: newId(), entityType, entityId, titleAr: h.title(e), snapshot: JSON.parse(JSON.stringify(e, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))) as Prisma.InputJsonValue, reason: reason.trim(), deletedById: actor.userId } });
    await audit(tx, actor, { action: 'DELETE', module: h.module, entityType, entityId, descriptionAr: `حذف ${h.title(e)} إلى سلة المحذوفات: ${reason}`, before: e });
    return entry;
  }, { timeout: 120000 });
}

export async function restore(actor: Actor, binId: string) {
  requireAdmin(actor);
  return prisma.$transaction(async (tx) => {
    const b = await tx.recycleBinEntry.findUnique({ where: { id: binId } });
    if (!b || b.restoredAt || b.purgedAt) throw Errors.notFound('السجل في سلة المحذوفات');
    const h = H[b.entityType]!;
    const e = await h.load(tx, b.entityId);
    if (!e) throw Errors.notFound('السجل');
    await h.apply(tx, actor, b.entityId, false, {});
    await tx.recycleBinEntry.update({ where: { id: binId }, data: { restoredAt: new Date(), restoredById: actor.userId } });
    await audit(tx, actor, { action: 'RESTORE', module: h.module, entityType: b.entityType, entityId: b.entityId, descriptionAr: `استرجاع ${b.titleAr} من سلة المحذوفات`, after: e });
  }, { timeout: 120000 });
}

export const PURGE_CONFIRMATION = 'حذف نهائي';

export async function purge(actor: Actor, binId: string, confirmation: string) {
  requireCapability(actor, 'delete.permanent');
  if (confirmation.trim() !== PURGE_CONFIRMATION) throw Errors.validation(`اكتب «${PURGE_CONFIRMATION}» للتأكيد.`);
  return prisma.$transaction(async (tx) => {
    const b = await tx.recycleBinEntry.findUnique({ where: { id: binId } });
    if (!b || b.restoredAt || b.purgedAt) throw Errors.notFound('السجل في سلة المحذوفات');
    const h = H[b.entityType]!;
    await h.purge(tx, b.entityId);
    await tx.recycleBinEntry.update({ where: { id: binId }, data: { purgedAt: new Date(), purgedById: actor.userId } });
    await audit(tx, actor, { action: 'PURGE', module: h.module, entityType: b.entityType, entityId: b.entityId, descriptionAr: `حذف نهائي لـ ${b.titleAr} (اللقطة محفوظة في السجل)`, before: b.snapshot });
  });
}

export async function listBin(actor: Actor) {
  requirePermission(actor, 'RECYCLE_BIN', 'view');
  return prisma.recycleBinEntry.findMany({ where: { restoredAt: null, purgedAt: null }, orderBy: { deletedAt: 'desc' }, take: 500 });
}

// ─────────────── admin date control (§12) ───────────────

const DATE_FIELDS: Record<string, { model: string; field: string; resync: (tx: Tx, actor: Actor, id: string) => Promise<void> }> = {
  Payment: { model: 'payment', field: 'businessDate', resync: async (tx, a, id) => { await syncPayment(tx, a, id); const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: { allocations: true } }); if (p.allocations.length === 1) await tx.paymentAllocation.update({ where: { id: p.allocations[0]!.id }, data: { businessDate: p.businessDate } }); await syncPayment(tx, a, id); await recalc(tx, a, [p.orderId, ...p.allocations.map((x) => x.orderId)]); } },
  Expense: { model: 'expense', field: 'businessDate', resync: async (tx, a, id) => { const { syncExpense } = await import('./expenses.service'); await syncExpense(tx, a, id); } },
  Fine: { model: 'fine', field: 'businessDate', resync: async (tx, a, id) => { await syncFine(tx, a, id); const f = await tx.fine.findUniqueOrThrow({ where: { id } }); if (!f.orderId && f.containerId) { const { reallocateContainer } = await import('./containers.service'); await reallocateContainer(tx, a, f.containerId); } await recalc(tx, a, [f.orderId]); } },
  OrderCostEntry: { model: 'orderCostEntry', field: 'businessDate', resync: async (tx, a, id) => { await syncCostEntry(tx, a, id); const c = await tx.orderCostEntry.findUniqueOrThrow({ where: { id } }); await recalc(tx, a, [c.orderId]); } },
  Order: { model: 'order', field: 'purchaseDate', resync: async (tx, a, id) => { await recalc(tx, a, [id]); } },
  ContainerCost: { model: 'container', field: 'costBusinessDate', resync: async (tx, a, id) => { await syncContainerCost(tx, a, id); const { reallocateContainer } = await import('./containers.service'); await reallocateContainer(tx, a, id); } },
  ContainerEtd: { model: 'container', field: 'etd', resync: async () => undefined },
  ContainerEta: { model: 'container', field: 'eta', resync: async () => undefined },
  SupplierPayment: { model: 'supplierPayment', field: 'businessDate', resync: async (tx, a, id) => { const { syncSupplierPayment } = await import('./suppliers.service'); await syncSupplierPayment(tx, a, id); } },
  CashTransfer: { model: 'cashTransfer', field: 'businessDate', resync: async (tx, a, id) => { const t = await tx.cashTransfer.findUniqueOrThrow({ where: { id } }); const { transferDocs } = await import('./treasury.service'); const { syncSource } = await import('./accounting/engine'); await syncSource(tx, a, 'CASH_TRANSFER', id, await transferDocs(tx, t)); } },
  EmployeeTransaction: { model: 'employeeTransaction', field: 'businessDate', resync: async (tx, a, id) => { const { syncEmployeeTx } = await import('./employees.service'); await syncEmployeeTx(tx, a, id); } },
  Discount: { model: 'discount', field: 'businessDate', resync: async (tx, a, id) => { const d = await tx.discount.findUniqueOrThrow({ where: { id } }); await recalc(tx, a, [d.orderId]); } },
};

/** Admin changes the business date of any record; accounting entries are re-dated automatically; audited with reason. */
export async function changeBusinessDate(actor: Actor, entityType: string, entityId: string, newDate: IsoDate, reason: string) {
  if (!hasCapability(actor, 'date.change_any')) throw Errors.forbidden('تغيير التواريخ');
  if (!reason || reason.trim().length < 3) throw Errors.validation('سبب تغيير التاريخ مطلوب.');
  const spec = DATE_FIELDS[entityType];
  if (!spec) throw Errors.validation('نوع سجل غير مدعوم لتغيير التاريخ.');
  return prisma.$transaction(async (tx) => {
    const model = (tx as unknown as Record<string, { findUnique: (a: unknown) => Promise<Record<string, unknown> | null>; update: (a: unknown) => Promise<unknown> }>)[spec.model]!;
    const before = await model.findUnique({ where: { id: entityId } });
    if (!before) throw Errors.notFound('السجل');
    const old = fromDbDate(before[spec.field] as Date | null);
    await model.update({ where: { id: entityId }, data: { [spec.field]: toDbDate(newDate), version: { increment: 1 }, updatedById: actor.userId } });
    await spec.resync(tx, actor, entityId);
    await audit(tx, actor, { action: 'DATE_CHANGE', module: 'ACCOUNTING', entityType, entityId, descriptionAr: `تغيير التاريخ من ${old ?? '—'} إلى ${newDate}: ${reason}`, before: { [spec.field]: old }, after: { [spec.field]: newDate } });
  }, { timeout: 120000 });
}
