import type { CostType, Currency, Prisma, Settlement } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId, newToken } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasCapability, hasField, requirePermission, type Actor } from './actor';
import { checkVin, computeOrder, normalizeVin } from '@/domain/order-calc';
import { convert, dec, round2, sum } from '@/domain/money';
import { fromDbDate, toDbDate, todayTripoli, yearOf, type IsoDate } from '@/domain/dates';
import { assertBusinessDate, getSetting, holidaySet, rateForDate, resolveRate, statusBySystemKey } from './settings.service';
import { nextDocNo } from './sequence.service';
import { syncCostEntry, syncCustomsEstimate, syncOrderFx, syncPayment, syncSale } from './ledger/projections';

// ─────────────── recalculation (the heart of §3.1) ───────────────

/**
 * Recompute every cached formula of an order from its source records and re-sync its ledger projections.
 * Always runs inside the caller's DB transaction (prompt §19: dependent values recalculated in the same transaction).
 */
export async function recalcOrder(tx: Tx, actor: Actor | null, orderId: string, opts: { skipContainer?: boolean } = {}): Promise<void> {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { allocation: true } });
  if (!opts.skipContainer && o.containerId && o.allocation?.containerId !== o.containerId) {
    const { reallocateContainer } = await import('./containers.service');
    await reallocateContainer(tx, actor, o.containerId); // calls back into recalcOrder with skipContainer
    return;
  }
  const costs = await tx.orderCostEntry.findMany({ where: { orderId, deletedAt: null } });
  const byType = (t: CostType) => round2(sum(costs.filter((c) => c.costType === t).map((c) => c.amountUsd)));
  const fines = await tx.fine.findMany({ where: { orderId, deletedAt: null, status: { not: 'WAIVED' } } });
  const companyFines = round2(sum(fines.filter((f) => f.chargedTo === 'COMPANY').map((f) => f.amountUsd)).plus(o.allocation && o.allocation.containerId === o.containerId ? dec(o.allocation.finesUsd) : 0));
  const inDeal = (x: { amount: unknown; currency: Currency; amountUsd: unknown; amountLyd: unknown }) =>
    x.currency === o.dealCurrency ? dec(x.amount as string) : o.dealCurrency === 'USD' ? dec(x.amountUsd as string) : dec(x.amountLyd as string);
  const customerFines = round2(sum(fines.filter((f) => f.chargedTo === 'CUSTOMER').map(inDeal)));
  const discounts = await tx.discount.findMany({ where: { orderId, deletedAt: null, status: 'APPROVED' } });
  const allocs = await tx.paymentAllocation.findMany({ where: { orderId, payment: { deletedAt: null, kind: 'RECEIPT' } } });
  const refunds = await tx.payment.findMany({ where: { orderId, deletedAt: null, kind: 'REFUND' } });
  const paid = round2(sum(allocs.map((a) => a.amountInDealCurrency)).minus(sum(refunds.map((r) => r.amountInDealCurrency ?? 0))));
  const p = o.containerId && o.allocation && o.allocation.containerId === o.containerId ? dec(o.allocation.amountUsd) : dec(0);
  const kU = byType('BID');
  const lU = byType('AUCTION_FEE');
  const mU = byType('US_TOWING');
  let customsRate: string | null = o.customsRateSnapshot?.toString() ?? null;
  if (customsRate === null && kU.plus(lU).plus(mU).plus(p).gt(0)) customsRate = String(await getSetting<string>('customs.rate', tx));
  const saleRate = o.saleRateSnapshot ?? dec(await rateForDate(todayTripoli(), tx));
  const r = computeOrder({
    k: kU, l: lU, m: mU, p, customsMode: o.customsMode, customsRate: customsRate ?? 0, customsActualUsd: byType('CUSTOMS_ACTUAL'),
    s: byType('PORT_CLEARANCE'), t: byType('LOCAL_TRANSPORT'), u: byType('REPAIR'), companyFinesUsd: companyFines, dealCurrency: o.dealCurrency,
    salePrice: o.salePrice, approvedDiscounts: sum(discounts.map((d) => d.amount)), saleRate, customerFines, paid,
    purchaseDate: fromDbDate(o.purchaseDate)!, deadlineDays: o.auctionDeadlineDays, holidays: await holidaySet(tx),
  });
  await tx.order.update({
    where: { id: orderId },
    data: {
      kBid: kU.toFixed(4), lAuctionFees: lU.toFixed(4), mUsTowing: mU.toFixed(4), nUsTotal: r.n.toFixed(4), pOceanShare: p.toFixed(4), qCif: r.q.toFixed(4),
      rCustoms: r.r.toFixed(4), sPort: byType('PORT_CLEARANCE').toFixed(4), tLocal: byType('LOCAL_TRANSPORT').toFixed(4), uRepair: byType('REPAIR').toFixed(4),
      companyFinesUsd: companyFines.toFixed(4), vTotalCost: r.v.toFixed(4), discountsTotal: round2(sum(discounts.map((d) => d.amount))).toFixed(4), wNet: r.wNet.toFixed(4),
      wNetUsd: r.wNetUsd.toFixed(4), xProfitUsd: r.x?.toFixed(4) ?? null, yMargin: r.y?.toFixed(6) ?? null, customerFines: customerFines.toFixed(4), abPaid: r.ab.toFixed(4),
      acRemaining: r.ac.toFixed(4), adAuctionDeadline: toDbDate(r.ad), customsRateSnapshot: customsRate ?? null,
    },
  });
  // basis for BY_VALUE allocation changed? → reallocate container (N changed)
  if (!opts.skipContainer && o.containerId && !dec(o.nUsTotal).eq(r.n)) {
    const c = await tx.container.findUnique({ where: { id: o.containerId } });
    if (c?.allocationMethod === 'BY_VALUE') {
      const { reallocateContainer } = await import('./containers.service');
      await reallocateContainer(tx, actor, o.containerId);
      return;
    }
  }
  await syncCustomsEstimate(tx, actor, orderId);
  await syncSale(tx, actor, orderId);
  await syncOrderFx(tx, actor, orderId);
}

/** Re-post every payment of the order (needed when the sale date / state changes: deposit vs receivable). */
async function resyncOrderPayments(tx: Tx, actor: Actor | null, orderId: string) {
  const pays = await tx.payment.findMany({ where: { OR: [{ orderId }, { allocations: { some: { orderId } } }] }, select: { id: true } });
  for (const p of pays) await syncPayment(tx, actor, p.id);
}

// ─────────────── create / update ───────────────

export interface QuickCosts { k?: string; l?: string; m?: string; s?: string; t?: string; u?: string }

export interface OrderInput {
  purchaseDate: IsoDate;
  auctionId: string;
  lotNo: string;
  vin: string;
  modelYear: number;
  makeId?: string | null;
  modelId?: string | null;
  modelText?: string | null;
  damageTypeId?: string | null;
  yardLocation?: string | null;
  containerId?: string | null;
  customerId?: string | null;
  portOfArrivalId?: string | null;
  dealCurrency: Currency;
  salePrice?: string;
  salesEmployeeId?: string | null;
  internalNotes?: string | null;
  version?: number;
}

async function validateOrder(tx: Tx, input: OrderInput, id?: string) {
  const vin = normalizeVin(input.vin);
  const vc = checkVin(vin);
  if (!vc.ok) throw Errors.validation(vc.error!);
  const lot = input.lotNo.trim();
  if (!lot) throw Errors.validation('رقم اللوت مطلوب.');
  const maxYear = yearOf(todayTripoli()) + 1;
  if (!Number.isInteger(input.modelYear) || input.modelYear < 1950 || input.modelYear > maxYear) throw Errors.validation(`سنة الصنع يجب أن تكون بين 1950 و${maxYear}.`);
  const auction = await tx.lookupItem.findFirst({ where: { id: input.auctionId, listType: 'AUCTION' } });
  if (!auction) throw Errors.validation('اختر المزاد.');
  const dupVin = await tx.order.findFirst({ where: { vin, vinActive: true, NOT: id ? { id } : undefined }, select: { orderNo: true, deletedAt: true } });
  if (dupVin) throw Errors.validation(dupVin.deletedAt ? `رقم الشاصي مسجل في طلبية محذوفة (${dupVin.orderNo}) — استرجعها من سلة المحذوفات أو احذفها نهائياً.` : `رقم الشاصي مسجل مسبقاً في الطلبية ${dupVin.orderNo}.`);
  const dupLot = await tx.order.findFirst({ where: { auctionId: input.auctionId, lotNo: lot, vinActive: true, deletedAt: null, NOT: id ? { id } : undefined }, select: { orderNo: true } });
  if (dupLot) throw Errors.validation(`رقم اللوت ${lot} مسجل مسبقاً لنفس المزاد (${dupLot.orderNo}).`);
  if (input.customerId) {
    const c = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!c || c.deletedAt) throw Errors.validation('العميل غير موجود.');
    if (c.isBlocked) throw Errors.validation(`العميل «${c.name}» محظور: ${c.blockedReason ?? ''}`);
  }
  if (input.containerId) {
    const c = await tx.container.findUnique({ where: { id: input.containerId } });
    if (!c || c.deletedAt) throw Errors.validation('الحاوية غير موجودة.');
  }
  if (input.salePrice && !/^\d+(\.\d{1,2})?$/.test(input.salePrice)) throw Errors.validation('سعر البيع غير صالح.');
  return { vin, lot, warning: vc.warning ?? null, auction };
}

export async function createOrder(actor: Actor, input: OrderInput & { costs?: QuickCosts }) {
  requirePermission(actor, 'ORDERS', 'create');
  assertBusinessDate(actor, input.purchaseDate, 'تاريخ الشراء');
  if (input.costs && Object.values(input.costs).some((v) => v && dec(v).gt(0)) && !hasField(actor, 'cost.view')) throw Errors.forbidden('إدخال التكاليف');
  if (input.salePrice && dec(input.salePrice).gt(0) && !hasField(actor, 'balance.view')) throw Errors.forbidden('تحديد سعر البيع');
  return prisma.$transaction(async (tx) => {
    const v = await validateOrder(tx, input);
    const id = newId();
    const orderNo = await nextDocNo(tx, 'ORDER', yearOf(todayTripoli()));
    const status = await statusBySystemKey('AWAITING_AUCTION_PAYMENT', tx);
    const deadlineDays = await getSetting<number>('auction.deadlineBusinessDays', tx);
    const saleRate = await rateForDate(todayTripoli(), tx);
    await tx.order.create({
      data: {
        id, orderNo, purchaseDate: toDbDate(input.purchaseDate), auctionId: input.auctionId, lotNo: v.lot, vin: v.vin, modelYear: input.modelYear,
        makeId: input.makeId ?? null, modelId: input.modelId ?? null, modelText: input.modelText ?? null, damageTypeId: input.damageTypeId ?? null,
        yardLocation: input.yardLocation ?? null, containerId: input.containerId ?? null, customerId: input.customerId ?? null, statusId: status.id,
        portOfArrivalId: input.portOfArrivalId ?? null, dealCurrency: input.dealCurrency, salePrice: input.salePrice || '0', saleRateSnapshot: saleRate,
        salesEmployeeId: input.salesEmployeeId ?? null, auctionDeadlineDays: deadlineDays, adAuctionDeadline: toDbDate(input.purchaseDate),
        trackingToken: newToken(), internalNotes: input.internalNotes ?? null, createdById: actor.userId,
      },
    });
    await tx.statusHistory.create({ data: { id: newId(), orderId: id, statusId: status.id, businessAt: new Date(`${input.purchaseDate}T12:00:00+02:00`), userId: actor.userId, note: 'إنشاء الطلبية', visibleToCustomer: true, source: 'SYSTEM', createdById: actor.userId } });
    if (input.costs) {
      const auctionSupplier = await tx.supplier.findFirst({ where: { supplierType: 'AUCTION', auctionLookupId: input.auctionId, deletedAt: null } });
      const map: Array<[keyof QuickCosts, CostType]> = [['k', 'BID'], ['l', 'AUCTION_FEE'], ['m', 'US_TOWING'], ['s', 'PORT_CLEARANCE'], ['t', 'LOCAL_TRANSPORT'], ['u', 'REPAIR']];
      for (const [key, type] of map) {
        const amt = input.costs[key];
        if (!amt || dec(amt).lte(0)) continue;
        const isAuction = type === 'BID' || type === 'AUCTION_FEE';
        if (isAuction && !auctionSupplier) throw Errors.validation('لا يوجد مورد مرتبط بهذا المزاد. أضفه من صفحة الموردين.');
        const supplierId = isAuction ? auctionSupplier!.id : null;
        await insertCost(tx, actor, id, { costType: type, businessDate: input.purchaseDate, amount: amt, currency: 'USD', exchangeRate: null, settlement: supplierId ? 'PAYABLE' : 'PAYABLE', supplierId: supplierId ?? (await defaultOtherSupplier(tx)), cashAccountId: null, description: null });
      }
    }
    await recalcOrder(tx, actor, id);
    const after = await tx.order.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: 'CREATE', module: 'ORDERS', entityType: 'Order', entityId: id, descriptionAr: `إنشاء الطلبية ${orderNo} (VIN ${v.vin}, لوت ${v.lot})`, after });
    return { order: after, warning: v.warning };
  });
}

/** Costs from the quick form without a chosen supplier go to a generic "other supplier" payable. */
async function defaultOtherSupplier(tx: Tx): Promise<string> {
  const s = await tx.supplier.findFirst({ where: { supplierType: 'OTHER', name: 'موردون متفرقون' } });
  if (s) return s.id;
  return (await tx.supplier.create({ data: { id: newId(), supplierType: 'OTHER', name: 'موردون متفرقون' } })).id;
}

export async function updateOrder(actor: Actor, id: string, input: OrderInput) {
  requirePermission(actor, 'ORDERS', 'edit');
  return prisma.$transaction(async (tx) => {
    const before = await tx.order.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw Errors.notFound('الطلبية');
    const v = await validateOrder(tx, input, id);
    if (fromDbDate(before.purchaseDate) !== input.purchaseDate) assertBusinessDate(actor, input.purchaseDate, 'تاريخ الشراء');
    // a caller without price visibility sends no price/currency: keep what is stored (never read "absent" as zero)
    const salePrice = input.salePrice === undefined ? dec(before.salePrice).toFixed(2) : input.salePrice || '0';
    const dealCurrency = hasField(actor, 'balance.view') ? input.dealCurrency : before.dealCurrency;
    const priceChanged = !dec(salePrice).eq(dec(before.salePrice)) || dealCurrency !== before.dealCurrency;
    if (priceChanged && !hasField(actor, 'balance.view')) throw Errors.forbidden('تعديل سعر البيع');
    if (before.saleStatus === 'CONFIRMED' && (priceChanged || input.customerId !== before.customerId)) {
      if (!actor.isAdmin) throw new AppError('SOLD_LOCKED', 'البيع مؤكد. تعديل السعر أو العميل أو العملة بعد تأكيد البيع للمدير فقط (ستُعاد قيود البيع تلقائياً).', 403);
    }
    if (!input.customerId && before.customerId && (await tx.payment.count({ where: { deletedAt: null, OR: [{ orderId: id }, { allocations: { some: { orderId: id } } }] } })) > 0) {
      throw Errors.validation('لا يمكن إزالة العميل من طلبية عليها دفعات. انقل الدفعات أولاً.');
    }
    if (input.customerId !== before.customerId && before.customerId && (await tx.payment.count({ where: { deletedAt: null, OR: [{ orderId: id }, { allocations: { some: { orderId: id } } }] } })) > 0) {
      throw Errors.validation('لا يمكن تغيير العميل لطلبية عليها دفعات من عميل آخر.');
    }
    const r = await tx.order.updateMany({
      where: { id, version: input.version ?? -1, deletedAt: null },
      data: {
        purchaseDate: toDbDate(input.purchaseDate), auctionId: input.auctionId, lotNo: v.lot, vin: v.vin, modelYear: input.modelYear, makeId: input.makeId ?? null,
        modelId: input.modelId ?? null, modelText: input.modelText ?? null, damageTypeId: input.damageTypeId ?? null, yardLocation: input.yardLocation ?? null,
        containerId: input.containerId ?? null, customerId: input.customerId ?? null, portOfArrivalId: input.portOfArrivalId ?? null, dealCurrency,
        salePrice, salesEmployeeId: input.salesEmployeeId ?? null, internalNotes: input.internalNotes ?? null,
        ...(priceChanged && before.saleStatus !== 'CONFIRMED' ? { saleRateSnapshot: await rateForDate(todayTripoli(), tx) } : {}),
        version: { increment: 1 }, updatedById: actor.userId,
      },
    });
    if (!r.count) throw Errors.conflict();
    await afterMembershipChange(tx, actor, id, before.containerId, input.containerId ?? null);
    await recalcOrder(tx, actor, id);
    if (input.customerId !== before.customerId) await resyncOrderPayments(tx, actor, id);
    const after = await tx.order.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: 'UPDATE', module: 'ORDERS', entityType: 'Order', entityId: id, descriptionAr: `تعديل الطلبية ${after.orderNo}`, before, after });
    if (fromDbDate(before.purchaseDate) !== input.purchaseDate) {
      await audit(tx, actor, { action: 'DATE_CHANGE', module: 'ORDERS', entityType: 'Order', entityId: id, descriptionAr: `تغيير تاريخ الشراء من ${fromDbDate(before.purchaseDate)} إلى ${input.purchaseDate}`, before: { purchaseDate: before.purchaseDate }, after: { purchaseDate: input.purchaseDate } });
    }
    return { order: after, warning: v.warning };
  });
}

/** Reallocate old and new containers when a car moves between containers. */
export async function afterMembershipChange(tx: Tx, actor: Actor | null, orderId: string, oldContainerId: string | null, newContainerId: string | null) {
  if (oldContainerId === newContainerId) return;
  const { reallocateContainer } = await import('./containers.service');
  if (oldContainerId) {
    await tx.containerAllocation.deleteMany({ where: { orderId, containerId: oldContainerId } });
    await reallocateContainer(tx, actor, oldContainerId);
  }
  if (newContainerId) {
    await reallocateContainer(tx, actor, newContainerId);
    const c = await tx.container.findUniqueOrThrow({ where: { id: newContainerId } });
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!o.portOfArrivalId && c.portOfArrivalId) await tx.order.update({ where: { id: orderId }, data: { portOfArrivalId: c.portOfArrivalId } });
  }
  if (!newContainerId) await recalcOrder(tx, actor, orderId, { skipContainer: true });
}

/** Bulk: assign several cars to one container (one transaction, one reallocation). */
export async function assignToContainer(actor: Actor, orderIds: string[], containerId: string | null) {
  requirePermission(actor, 'ORDERS', 'edit');
  return prisma.$transaction(async (tx) => {
    const orders = await tx.order.findMany({ where: { id: { in: orderIds }, deletedAt: null } });
    const oldContainers = new Set(orders.map((o) => o.containerId).filter((x): x is string => !!x));
    await tx.order.updateMany({ where: { id: { in: orders.map((o) => o.id) } }, data: { containerId, version: { increment: 1 }, updatedById: actor.userId } });
    await tx.containerAllocation.deleteMany({ where: { orderId: { in: orders.map((o) => o.id) }, NOT: containerId ? { containerId } : undefined } });
    const { reallocateContainer } = await import('./containers.service');
    for (const c of oldContainers) if (c !== containerId) await reallocateContainer(tx, actor, c);
    if (containerId) await reallocateContainer(tx, actor, containerId);
    else for (const o of orders) await recalcOrder(tx, actor, o.id, { skipContainer: true });
    for (const o of orders) {
      await audit(tx, actor, { action: 'UPDATE', module: 'ORDERS', entityType: 'Order', entityId: o.id, descriptionAr: containerId ? `ربط ${o.orderNo} بحاوية (إجراء جماعي)` : `فك ربط ${o.orderNo} من الحاوية`, before: { containerId: o.containerId }, after: { containerId } });
    }
    return { count: orders.length };
  });
}

// ─────────────── cost entries ───────────────

export interface CostInput {
  costType: CostType;
  businessDate: IsoDate;
  amount: string;
  currency: Currency;
  exchangeRate: string | null;
  settlement: Settlement;
  supplierId: string | null;
  cashAccountId: string | null;
  description: string | null;
}

async function insertCost(tx: Tx, actor: Actor, orderId: string, input: CostInput) {
  if (input.settlement === 'PAYABLE' && !input.supplierId) throw Errors.validation('اختر المورد (الجهة الدائنة) أو اختر الدفع من خزينة.');
  if (input.settlement === 'CASH') {
    if (!input.cashAccountId) throw Errors.validation('اختر الخزينة التي دُفع منها المبلغ.');
    const { getCashAccount } = await import('./treasury.service');
    await getCashAccount(tx, input.cashAccountId);
  }
  const rate = await resolveRate(actor, input.businessDate, input.exchangeRate, tx);
  const cv = convert(input.amount, input.currency, rate);
  const c = await tx.orderCostEntry.create({
    data: {
      id: newId(), orderId, costType: input.costType, businessDate: toDbDate(input.businessDate), amount: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate,
      amountUsd: cv.amountUsd.toFixed(4), amountLyd: cv.amountLyd.toFixed(4), settlement: input.settlement, supplierId: input.settlement === 'PAYABLE' ? input.supplierId : null,
      cashAccountId: input.settlement === 'CASH' ? input.cashAccountId : null, description: input.description, createdById: actor.userId,
    },
  });
  await syncCostEntry(tx, actor, c.id);
  return c;
}

const COST_LABEL: Record<CostType, string> = {
  BID: 'سعر المزايدة', AUCTION_FEE: 'رسوم المزاد', US_TOWING: 'سحب داخلي أمريكا', CUSTOMS_ACTUAL: 'الجمارك الفعلية', PORT_CLEARANCE: 'ميناء وتخليص', LOCAL_TRANSPORT: 'نقل محلي', REPAIR: 'إصلاح / صيانة',
};

export async function addCost(actor: Actor, orderId: string, input: CostInput) {
  requirePermission(actor, 'ORDERS', 'edit');
  if (!hasField(actor, 'cost.view')) throw Errors.forbidden('إدخال التكاليف');
  if (input.costType === 'CUSTOMS_ACTUAL' && !hasField(actor, 'customs.override')) throw Errors.forbidden('إدخال الجمارك الفعلية');
  assertBusinessDate(actor, input.businessDate);
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId } });
    if (!o || o.deletedAt) throw Errors.notFound('الطلبية');
    const c = await insertCost(tx, actor, orderId, input);
    if (input.costType === 'CUSTOMS_ACTUAL' && o.customsMode !== 'ACTUAL') {
      await tx.order.update({ where: { id: orderId }, data: { customsMode: 'ACTUAL' } });
      await audit(tx, actor, { action: 'OVERRIDE', module: 'ORDERS', entityType: 'Order', entityId: orderId, descriptionAr: `استبدال الجمارك التقديرية (${dec(o.rCustoms).toFixed(2)}$) بالقيمة الفعلية للطلبية ${o.orderNo}`, before: { customsMode: 'ESTIMATE', rCustoms: o.rCustoms }, after: { customsMode: 'ACTUAL' } });
    }
    await recalcOrder(tx, actor, orderId);
    await audit(tx, actor, { action: 'CREATE', module: 'ORDERS', entityType: 'OrderCostEntry', entityId: c.id, descriptionAr: `إضافة ${COST_LABEL[c.costType]} ${c.amount.toFixed(2)} ${c.currency} للطلبية ${o.orderNo}`, after: c });
    return c;
  });
}

export async function updateCost(actor: Actor, costId: string, input: CostInput & { version: number }) {
  requirePermission(actor, 'ORDERS', 'edit');
  if (!hasField(actor, 'cost.view')) throw Errors.forbidden('تعديل التكاليف');
  return prisma.$transaction(async (tx) => {
    const before = await tx.orderCostEntry.findUnique({ where: { id: costId }, include: { order: true } });
    if (!before || before.deletedAt) throw Errors.notFound('بند التكلفة');
    if (before.costType === 'CUSTOMS_ACTUAL' || input.costType === 'CUSTOMS_ACTUAL') if (!hasField(actor, 'customs.override')) throw Errors.forbidden();
    if (fromDbDate(before.businessDate) !== input.businessDate) assertBusinessDate(actor, input.businessDate);
    if (input.settlement === 'PAYABLE' && !input.supplierId) throw Errors.validation('اختر المورد.');
    if (input.settlement === 'CASH' && !input.cashAccountId) throw Errors.validation('اختر الخزينة.');
    const rate = await resolveRate(actor, input.businessDate, input.exchangeRate, tx);
    const cv = convert(input.amount, input.currency, rate);
    const r = await tx.orderCostEntry.updateMany({
      where: { id: costId, version: input.version, deletedAt: null },
      data: {
        costType: input.costType, businessDate: toDbDate(input.businessDate), amount: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate, amountUsd: cv.amountUsd.toFixed(4),
        amountLyd: cv.amountLyd.toFixed(4), settlement: input.settlement, supplierId: input.settlement === 'PAYABLE' ? input.supplierId : null,
        cashAccountId: input.settlement === 'CASH' ? input.cashAccountId : null, description: input.description, version: { increment: 1 }, updatedById: actor.userId,
      },
    });
    if (!r.count) throw Errors.conflict();
    await syncCostEntry(tx, actor, costId);
    await recalcOrder(tx, actor, before.orderId);
    const after = await tx.orderCostEntry.findUniqueOrThrow({ where: { id: costId } });
    await audit(tx, actor, { action: 'UPDATE', module: 'ORDERS', entityType: 'OrderCostEntry', entityId: costId, descriptionAr: `تعديل ${COST_LABEL[after.costType]} للطلبية ${before.order.orderNo}`, before, after });
    return after;
  });
}

/** Revert customs to the estimate (admin) — removes no records, only switches the mode. */
export async function revertCustomsToEstimate(actor: Actor, orderId: string, reason: string) {
  if (!actor.isAdmin) throw Errors.forbidden();
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    const actuals = await tx.orderCostEntry.count({ where: { orderId, costType: 'CUSTOMS_ACTUAL', deletedAt: null } });
    if (actuals > 0) throw Errors.validation('احذف بنود الجمارك الفعلية أولاً.');
    await tx.order.update({ where: { id: orderId }, data: { customsMode: 'ESTIMATE' } });
    await recalcOrder(tx, actor, orderId);
    await audit(tx, actor, { action: 'OVERRIDE', module: 'ORDERS', entityType: 'Order', entityId: orderId, descriptionAr: `العودة للجمارك التقديرية للطلبية ${o.orderNo}: ${reason}` });
  });
}

/** Admin: re-snapshot the customs rate with the current setting (D-09). */
export async function resnapshotCustomsRate(actor: Actor, orderId: string) {
  if (!hasField(actor, 'customs.override')) throw Errors.forbidden();
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    const rate = await getSetting<string>('customs.rate', tx);
    await tx.order.update({ where: { id: orderId }, data: { customsRateSnapshot: rate } });
    await recalcOrder(tx, actor, orderId);
    await audit(tx, actor, { action: 'OVERRIDE', module: 'ORDERS', entityType: 'Order', entityId: orderId, descriptionAr: `إعادة احتساب نسبة الجمارك للطلبية ${o.orderNo} بالنسبة الحالية ${rate}`, before: { customsRateSnapshot: o.customsRateSnapshot }, after: { customsRateSnapshot: rate } });
  });
}

// ─────────────── sale confirmation (P-12/P-14) ───────────────

export async function confirmSale(actor: Actor, orderId: string, input: { businessDate: IsoDate; version: number }) {
  requirePermission(actor, 'ORDERS', 'edit');
  if (!hasField(actor, 'balance.view')) throw Errors.forbidden('تأكيد البيع');
  assertBusinessDate(actor, input.businessDate, 'تاريخ البيع');
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId } });
    if (!o || o.deletedAt) throw Errors.notFound('الطلبية');
    if (o.saleStatus === 'CONFIRMED') throw Errors.validation('البيع مؤكد مسبقاً.');
    if (!o.customerId) throw Errors.validation('اختر العميل قبل تأكيد البيع.');
    if (dec(o.salePrice).lte(0)) throw Errors.validation('أدخل سعر البيع قبل تأكيد البيع.');
    const r = await tx.order.updateMany({ where: { id: orderId, version: input.version }, data: { saleStatus: 'CONFIRMED', saleBusinessDate: toDbDate(input.businessDate), saleRateSnapshot: o.dealCurrency === 'LYD' ? await rateForDate(input.businessDate, tx) : o.saleRateSnapshot, version: { increment: 1 }, updatedById: actor.userId } });
    if (!r.count) throw Errors.conflict();
    await recalcOrder(tx, actor, orderId);
    await resyncOrderPayments(tx, actor, orderId);
    await syncSale(tx, actor, orderId);
    await syncOrderFx(tx, actor, orderId);
    await audit(tx, actor, { action: 'SALE_CONFIRM', module: 'ORDERS', entityType: 'Order', entityId: orderId, descriptionAr: `تأكيد بيع ${o.orderNo} بتاريخ ${input.businessDate}`, after: { saleStatus: 'CONFIRMED', saleBusinessDate: input.businessDate } });
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  });
}

/** Cancel a confirmed sale (car returned / deal cancelled) — reverses revenue, COGS, deposit application (P-31). */
export async function cancelSale(actor: Actor, orderId: string, reason: string) {
  if (!actor.isAdmin) throw Errors.forbidden('إلغاء البيع');
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (o.saleStatus !== 'CONFIRMED') throw Errors.validation('البيع غير مؤكد.');
    await tx.order.update({ where: { id: orderId }, data: { saleStatus: 'NONE', saleBusinessDate: null, version: { increment: 1 } } });
    await recalcOrder(tx, actor, orderId);
    await resyncOrderPayments(tx, actor, orderId);
    await syncSale(tx, actor, orderId);
    await syncOrderFx(tx, actor, orderId);
    await audit(tx, actor, { action: 'SALE_CANCEL', module: 'ORDERS', entityType: 'Order', entityId: orderId, descriptionAr: `إلغاء بيع ${o.orderNo}: ${reason}`, before: { saleStatus: 'CONFIRMED', saleBusinessDate: o.saleBusinessDate } });
  });
}

/** Admin changes the sale date (re-dates revenue/COGS automatically). */
export async function changeSaleDate(actor: Actor, orderId: string, newDate: IsoDate, reason: string) {
  if (!hasCapability(actor, 'date.change_any')) throw Errors.forbidden('تغيير التواريخ');
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (o.saleStatus !== 'CONFIRMED') throw Errors.validation('البيع غير مؤكد.');
    await tx.order.update({ where: { id: orderId }, data: { saleBusinessDate: toDbDate(newDate), version: { increment: 1 } } });
    await resyncOrderPayments(tx, actor, orderId);
    await syncSale(tx, actor, orderId);
    await syncOrderFx(tx, actor, orderId);
    await audit(tx, actor, { action: 'DATE_CHANGE', module: 'ORDERS', entityType: 'Order', entityId: orderId, descriptionAr: `تغيير تاريخ البيع ${o.orderNo} من ${fromDbDate(o.saleBusinessDate)} إلى ${newDate}: ${reason}`, before: { saleBusinessDate: fromDbDate(o.saleBusinessDate) }, after: { saleBusinessDate: newDate } });
  });
}

// ─────────────── read (with field-level redaction) ───────────────

const COST_FIELDS = ['kBid', 'lAuctionFees', 'mUsTowing', 'nUsTotal', 'pOceanShare', 'qCif', 'rCustoms', 'sPort', 'tLocal', 'uRepair', 'companyFinesUsd', 'vTotalCost', 'customsRateSnapshot', 'costEntries', 'allocation'];
const PROFIT_FIELDS = ['xProfitUsd', 'yMargin'];
const BALANCE_FIELDS = ['salePrice', 'wNet', 'wNetUsd', 'discountsTotal', 'customerFines', 'abPaid', 'acRemaining', 'discounts', 'payments'];

/** Server-side field-level security: strips what the caller may not see (never rely on the UI). */
export function redactOrder<T extends Record<string, unknown>>(actor: Actor, o: T): T {
  const out: Record<string, unknown> = { ...o };
  if (!hasField(actor, 'cost.view')) for (const k of COST_FIELDS) if (k in out) out[k] = null;
  if (!hasField(actor, 'profit.view')) for (const k of PROFIT_FIELDS) if (k in out) out[k] = null;
  if (!hasField(actor, 'balance.view')) for (const k of BALANCE_FIELDS) if (k in out) out[k] = null;
  if (Array.isArray(out.fines) && !hasField(actor, 'cost.view')) out.fines = (out.fines as Array<Record<string, unknown>>).filter((f) => f.chargedTo === 'CUSTOMER');
  if (Array.isArray(out.fines) && !hasField(actor, 'balance.view')) out.fines = [];
  return out as T;
}

export async function getOrder(actor: Actor, id: string) {
  requirePermission(actor, 'ORDERS', 'view');
  const o = await prisma.order.findUnique({
    where: { id },
    include: {
      status: true, customer: true, container: { include: { shippingLine: { select: { name: true } } } }, allocation: true, salesEmployee: { select: { id: true, fullName: true } },
      costEntries: { where: { deletedAt: null }, orderBy: [{ businessDate: 'asc' }, { createdAt: 'asc' }], include: { supplier: { select: { name: true } } } },
      statusHistory: { where: { deletedAt: null }, include: { status: true }, orderBy: { businessAt: 'desc' } },
      discounts: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
      fines: { where: { deletedAt: null }, orderBy: { businessDate: 'desc' } },
      domesticShipments: { where: { deletedAt: null }, orderBy: { businessDate: 'desc' } },
    },
  });
  if (!o || o.deletedAt) throw Errors.notFound('الطلبية');
  const payments = await prisma.payment.findMany({
    where: { deletedAt: null, OR: [{ orderId: id }, { allocations: { some: { orderId: id } } }] },
    include: { allocations: { where: { orderId: id } } },
    orderBy: { businessDate: 'asc' },
  });
  return redactOrder(actor, { ...o, payments });
}

export type OrderDetail = Awaited<ReturnType<typeof getOrder>>;
export type { Prisma };
