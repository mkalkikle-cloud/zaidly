import type { Currency, DomesticPayer, Settlement, SupplierType } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasField, requirePermission, type Actor } from './actor';
import { accountId, syncSource, type PostingDoc } from './accounting/engine';
import { convert, dec, round2 } from '@/domain/money';
import { addDays, fromDbDate, toDbDate, type IsoDate } from '@/domain/dates';
import { assertBusinessDate, resolveRate } from './settings.service';
import { getCashAccount } from './treasury.service';
import { payableKey } from './ledger/projections';
import type { AccKey } from '@/domain/seed-data';

const PAYABLE_KEYS: AccKey[] = ['AP_AUCTION', 'AP_SHIPPING', 'AP_CLEARANCE', 'AP_TRANSPORT', 'AP_OTHER'];
export const SUPPLIER_TYPE_AR: Record<SupplierType, string> = { AUCTION: 'مزاد', SHIPPING_LINE: 'خط ملاحة', CLEARANCE_AGENT: 'مخلّص جمركي', TRANSPORTER: 'ناقل / سحب', OTHER: 'أخرى' };

export async function upsertSupplier(actor: Actor, input: { id?: string; supplierType: SupplierType; name: string; phone?: string | null; notes?: string | null; defaultCurrency: Currency; isActive?: boolean; version?: number }) {
  requirePermission(actor, 'SUPPLIERS', input.id ? 'edit' : 'create');
  if (!input.name.trim()) throw Errors.validation('اسم المورد مطلوب.');
  return prisma.$transaction(async (tx) => {
    const dup = await tx.supplier.findFirst({ where: { supplierType: input.supplierType, name: input.name.trim(), deletedAt: null, NOT: input.id ? { id: input.id } : undefined } });
    if (dup) throw Errors.validation('يوجد مورد بنفس الاسم والنوع.');
    if (input.id) {
      const before = await tx.supplier.findUniqueOrThrow({ where: { id: input.id } });
      if (before.supplierType !== input.supplierType && (await tx.journalLine.count({ where: { supplierId: input.id } })) > 0) throw Errors.validation('لا يمكن تغيير نوع مورد عليه حركات محاسبية.');
      const r = await tx.supplier.updateMany({ where: { id: input.id, version: input.version ?? -1 }, data: { supplierType: input.supplierType, name: input.name.trim(), phone: input.phone ?? null, notes: input.notes ?? null, defaultCurrency: input.defaultCurrency, isActive: input.isActive ?? true, version: { increment: 1 }, updatedById: actor.userId } });
      if (!r.count) throw Errors.conflict();
      const after = await tx.supplier.findUniqueOrThrow({ where: { id: input.id } });
      await audit(tx, actor, { action: 'UPDATE', module: 'SUPPLIERS', entityType: 'Supplier', entityId: input.id, descriptionAr: `تعديل المورد «${after.name}»`, before, after });
      return after;
    }
    const s = await tx.supplier.create({ data: { id: newId(), supplierType: input.supplierType, name: input.name.trim(), phone: input.phone ?? null, notes: input.notes ?? null, defaultCurrency: input.defaultCurrency, createdById: actor.userId } });
    await audit(tx, actor, { action: 'CREATE', module: 'SUPPLIERS', entityType: 'Supplier', entityId: s.id, descriptionAr: `إضافة المورد «${s.name}» (${SUPPLIER_TYPE_AR[s.supplierType]})`, after: s });
    return s;
  });
}

/** Amount we owe the supplier (USD): Σ credits − debits on payable accounts, minus advances paid. */
export async function supplierBalance(db: Tx | typeof prisma, supplierId: string, to?: IsoDate) {
  const ids = await Promise.all([...PAYABLE_KEYS, 'SUPPLIER_ADVANCES' as const].map((k) => accountId(db, k)));
  const r = await db.journalLine.aggregate({ where: { supplierId, accountId: { in: ids }, ...(to ? { entry: { businessDate: { lte: toDbDate(to) } } } : {}) }, _sum: { debitUsd: true, creditUsd: true } });
  return dec(r._sum.creditUsd).minus(dec(r._sum.debitUsd));
}

export async function listSuppliers(actor: Actor) {
  requirePermission(actor, 'SUPPLIERS', 'view');
  const rows = await prisma.supplier.findMany({ where: { deletedAt: null }, orderBy: [{ supplierType: 'asc' }, { name: 'asc' }] });
  const show = hasField(actor, 'supplier_price.view') || hasField(actor, 'cost.view');
  return Promise.all(rows.map(async (s) => ({ ...s, balanceUsd: show ? (await supplierBalance(prisma, s.id)).toFixed(2) : null })));
}

export async function supplierStatement(actor: Actor, supplierId: string, from?: IsoDate, to?: IsoDate) {
  requirePermission(actor, 'SUPPLIERS', 'view');
  if (!hasField(actor, 'supplier_price.view') && !hasField(actor, 'cost.view')) throw Errors.forbidden('كشف حساب المورد');
  const s = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
  const ids = await Promise.all([...PAYABLE_KEYS, 'SUPPLIER_ADVANCES' as const].map((k) => accountId(prisma, k)));
  const opening = from ? await supplierBalance(prisma, supplierId, addDays(from, -1)) : dec(0);
  const lines = await prisma.journalLine.findMany({
    where: { supplierId, accountId: { in: ids }, entry: { businessDate: { ...(from ? { gte: toDbDate(from) } : {}), ...(to ? { lte: toDbDate(to) } : {}) } } },
    include: { entry: { select: { businessDate: true, descriptionAr: true, entryNo: true, kind: true } } },
    orderBy: [{ entry: { businessDate: 'asc' } }, { entry: { postedAt: 'asc' } }, { lineNo: 'asc' }],
  });
  let bal = opening;
  const rows = lines.map((l) => {
    bal = bal.plus(dec(l.creditUsd)).minus(dec(l.debitUsd));
    return { id: l.id, date: fromDbDate(l.entry.businessDate)!, entryNo: l.entry.entryNo, description: l.entry.descriptionAr, charge: dec(l.creditUsd).toFixed(2), paid: dec(l.debitUsd).toFixed(2), currency: l.currency, original: dec(l.amountOriginal).toFixed(2), balance: bal.toFixed(2), reversal: l.entry.kind === 'REVERSAL' };
  });
  return { supplier: s, opening: opening.toFixed(2), closing: bal.toFixed(2), rows };
}

// ─────────────── supplier payments (P-03) ───────────────

export async function syncSupplierPayment(tx: Tx, actor: Actor | null, id: string) {
  const p = await tx.supplierPayment.findUniqueOrThrow({ where: { id }, include: { supplier: true } });
  const docs: PostingDoc[] = [];
  if (!p.deletedAt) {
    const ca = await tx.cashAccount.findUniqueOrThrow({ where: { id: p.cashAccountId } });
    const memo = `${p.isAdvance ? 'دفعة مقدمة' : 'سداد'} للمورد ${p.supplier.name}`;
    docs.push({
      businessDate: fromDbDate(p.businessDate)!, descriptionAr: memo,
      lines: [
        { account: p.isAdvance ? 'SUPPLIER_ADVANCES' : await payableKey(tx, p.supplierId), debit: p.amountUsd, currency: p.currency, amountOriginal: p.amount, rate: p.exchangeRate, amountLyd: p.amountLyd, supplierId: p.supplierId, memo },
        { account: { id: ca.glAccountId }, credit: p.amountUsd, currency: ca.currency, amountOriginal: p.amount, rate: p.exchangeRate, amountLyd: p.amountLyd, cashAccountId: ca.id, memo },
      ],
    });
  }
  await syncSource(tx, actor, 'SUPPLIER_PAYMENT', id, docs);
  await syncSupplierFx(tx, actor, p.supplierId);
}

/** Realized FX when a supplier's LYD-denominated payable is fully settled. */
export async function syncSupplierFx(tx: Tx, actor: Actor | null, supplierId: string) {
  const docs: PostingDoc[] = [];
  for (const key of PAYABLE_KEYS) {
    const id = await accountId(tx, key);
    const lines = await tx.journalLine.findMany({ where: { supplierId, accountId: id, currency: 'LYD', entry: { NOT: { sourceType: 'SUPPLIER_FX' } } }, select: { debitUsd: true, creditUsd: true, amountOriginal: true, entry: { select: { businessDate: true } } } });
    if (!lines.length) continue;
    let native = dec(0);
    let usd = dec(0);
    let last = '0000-00-00';
    for (const l of lines) {
      const cr = dec(l.creditUsd).gt(0);
      native = cr ? native.plus(dec(l.amountOriginal)) : native.minus(dec(l.amountOriginal));
      usd = usd.plus(dec(l.creditUsd)).minus(dec(l.debitUsd));
      const d = fromDbDate(l.entry.businessDate)!;
      if (d > last) last = d;
    }
    if (native.isZero() && !usd.isZero()) {
      const memo = 'فرق عملة محقق عند تسوية حساب المورد';
      const gain = usd.gt(0); // payable still shows a credit → we paid less USD than recorded → gain
      docs.push({ businessDate: last, descriptionAr: memo, lines: [
        { account: key, [gain ? 'debit' : 'credit']: usd.abs(), currency: 'LYD', amountOriginal: '0', rate: '1', amountLyd: '0', supplierId, memo },
        { account: gain ? 'FX_GAIN' : 'FX_LOSS', [gain ? 'credit' : 'debit']: usd.abs(), currency: 'USD', amountOriginal: usd.abs(), rate: '1', memo },
      ] } as PostingDoc);
    }
  }
  await syncSource(tx, actor, 'SUPPLIER_FX', supplierId, docs);
}

export async function saveSupplierPayment(actor: Actor, input: { id?: string; version?: number; supplierId: string; businessDate: IsoDate; amount: string; currency: Currency; exchangeRate?: string | null; cashAccountId: string; isAdvance?: boolean; orderId?: string | null; notes?: string | null }) {
  requirePermission(actor, 'SUPPLIERS', input.id ? 'edit' : 'create');
  if (!hasField(actor, 'supplier_price.view') && !hasField(actor, 'cost.view')) throw Errors.forbidden('دفعات الموردين');
  assertBusinessDate(actor, input.businessDate);
  return prisma.$transaction(async (tx) => {
    const s = await tx.supplier.findUnique({ where: { id: input.supplierId } });
    if (!s || s.deletedAt) throw Errors.notFound('المورد');
    const ca = await getCashAccount(tx, input.cashAccountId);
    if (ca.currency !== input.currency) throw Errors.validation('عملة الخزينة يجب أن تطابق عملة الدفعة.');
    const rate = await resolveRate(actor, input.businessDate, input.exchangeRate, tx);
    const cv = convert(input.amount, input.currency, rate);
    if (cv.amount.lte(0)) throw Errors.validation('المبلغ يجب أن يكون أكبر من صفر.');
    const { balanceNative } = await import('./accounting/engine');
    const prev = input.id ? await tx.supplierPayment.findUnique({ where: { id: input.id } }) : null;
    const bal = await balanceNative(tx, { cashAccountId: ca.id, accountIds: [ca.glAccountId] }, ca.currency);
    const avail = bal.native.plus(prev && prev.cashAccountId === ca.id && !prev.deletedAt ? dec(prev.amount) : 0);
    if (avail.lt(cv.amount)) throw Errors.validation(`الرصيد غير كافٍ في «${ca.nameAr}» (${avail.toFixed(2)}).`);
    const data = { supplierId: s.id, businessDate: toDbDate(input.businessDate), amount: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate, amountUsd: cv.amountUsd.toFixed(4), amountLyd: cv.amountLyd.toFixed(4), cashAccountId: ca.id, isAdvance: !!input.isAdvance, orderId: input.orderId ?? null, notes: input.notes ?? null };
    let p;
    if (input.id) {
      const r = await tx.supplierPayment.updateMany({ where: { id: input.id, version: input.version ?? -1, deletedAt: null }, data: { ...data, version: { increment: 1 }, updatedById: actor.userId } });
      if (!r.count) throw Errors.conflict();
      p = await tx.supplierPayment.findUniqueOrThrow({ where: { id: input.id } });
      await audit(tx, actor, { action: 'UPDATE', module: 'SUPPLIERS', entityType: 'SupplierPayment', entityId: p.id, descriptionAr: `تعديل دفعة للمورد «${s.name}»`, before: prev, after: p });
    } else {
      p = await tx.supplierPayment.create({ data: { id: newId(), ...data, createdById: actor.userId } });
      await audit(tx, actor, { action: 'CREATE', module: 'SUPPLIERS', entityType: 'SupplierPayment', entityId: p.id, descriptionAr: `${p.isAdvance ? 'دفعة مقدمة' : 'سداد'} ${cv.amount.toFixed(2)} ${input.currency} للمورد «${s.name}» من «${ca.nameAr}»`, after: p });
    }
    await syncSupplierPayment(tx, actor, p.id);
    return p;
  });
}

// ─────────────── domestic shipping inside Libya (§6) ───────────────

export interface DomesticInput {
  orderId: string;
  destinationCityId?: string | null;
  destinationText?: string | null;
  carrierName?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  costAmount: string;
  currency: Currency;
  exchangeRate?: string | null;
  payer: DomesticPayer;
  settlement: Settlement;
  supplierId?: string | null;
  cashAccountId?: string | null;
  businessDate: IsoDate;
  version?: number;
}

export async function saveDomesticShipment(actor: Actor, input: DomesticInput & { id?: string }) {
  requirePermission(actor, 'ORDERS', 'edit');
  assertBusinessDate(actor, input.businessDate);
  if (input.payer === 'COMPANY' && dec(input.costAmount || 0).gt(0) && !hasField(actor, 'cost.view')) throw Errors.forbidden('تكلفة الشحن الداخلي');
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!o || o.deletedAt) throw Errors.notFound('الطلبية');
    const rate = await resolveRate(actor, input.businessDate, input.exchangeRate, tx);
    const cv = convert(input.costAmount || '0', input.currency, rate);
    const prev = input.id ? await tx.domesticShipment.findUnique({ where: { id: input.id } }) : null;
    const base = {
      orderId: o.id, destinationCityId: input.destinationCityId ?? null, destinationText: input.destinationText ?? null, carrierName: input.carrierName ?? null, driverName: input.driverName ?? null,
      driverPhone: input.driverPhone ?? null, costAmount: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate, amountUsd: cv.amountUsd.toFixed(4), amountLyd: cv.amountLyd.toFixed(4),
      payer: input.payer, settlement: input.settlement, supplierId: input.supplierId ?? null, cashAccountId: input.cashAccountId ?? null, businessDate: toDbDate(input.businessDate),
    };
    // company-paid → a LOCAL_TRANSPORT (T) cost line on the car, linked to this record
    let costEntryId = prev?.costEntryId ?? null;
    const { syncCostEntry } = await import('./ledger/projections');
    if (input.payer === 'COMPANY' && cv.amount.gt(0)) {
      if (input.settlement === 'PAYABLE' && !input.supplierId) throw Errors.validation('اختر الناقل (المورد) أو الدفع من خزينة.');
      if (input.settlement === 'CASH' && !input.cashAccountId) throw Errors.validation('اختر الخزينة.');
      const costData = { orderId: o.id, costType: 'LOCAL_TRANSPORT' as const, businessDate: toDbDate(input.businessDate), amount: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate, amountUsd: cv.amountUsd.toFixed(4), amountLyd: cv.amountLyd.toFixed(4), settlement: input.settlement, supplierId: input.settlement === 'PAYABLE' ? input.supplierId! : null, cashAccountId: input.settlement === 'CASH' ? input.cashAccountId! : null, description: `شحن داخلي إلى ${input.destinationText ?? ''}`.trim(), deletedAt: null };
      if (costEntryId) await tx.orderCostEntry.update({ where: { id: costEntryId }, data: { ...costData, version: { increment: 1 }, updatedById: actor.userId } });
      else costEntryId = (await tx.orderCostEntry.create({ data: { id: newId(), ...costData, createdById: actor.userId } })).id;
      await syncCostEntry(tx, actor, costEntryId);
    } else if (costEntryId) {
      await tx.orderCostEntry.update({ where: { id: costEntryId }, data: { deletedAt: new Date(), deletedById: actor.userId, deleteReason: 'الشحن الداخلي على العميل' } });
      await syncCostEntry(tx, actor, costEntryId);
      costEntryId = null;
    }
    let rec;
    if (input.id) {
      const r = await tx.domesticShipment.updateMany({ where: { id: input.id, version: input.version ?? -1, deletedAt: null }, data: { ...base, costEntryId, version: { increment: 1 }, updatedById: actor.userId } });
      if (!r.count) throw Errors.conflict();
      rec = await tx.domesticShipment.findUniqueOrThrow({ where: { id: input.id } });
    } else {
      rec = await tx.domesticShipment.create({ data: { id: newId(), ...base, costEntryId, createdById: actor.userId } });
    }
    const { recalcOrder } = await import('./orders.service');
    await recalcOrder(tx, actor, o.id);
    await audit(tx, actor, { action: input.id ? 'UPDATE' : 'CREATE', module: 'ORDERS', entityType: 'DomesticShipment', entityId: rec.id, descriptionAr: `شحن داخلي للطلبية ${o.orderNo} إلى ${input.destinationText ?? ''} (${input.payer === 'COMPANY' ? 'على الشركة' : 'يدفعه العميل للناقل'})`, before: prev, after: rec });
    return rec;
  });
}

export { round2 };
