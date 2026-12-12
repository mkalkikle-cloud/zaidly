import type { Currency, Prisma } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasField, requireAdmin, requirePermission, type Actor } from './actor';
import { nextDocNo } from './sequence.service';
import { accountId, syncSource, type PostingDoc } from './accounting/engine';
import { convert, dec, round2, sum } from '@/domain/money';
import { addDays, fromDbDate, toDbDate, todayTripoli, type IsoDate } from '@/domain/dates';
import { assertBusinessDate, resolveRate } from './settings.service';

/** Normalize Libyan/international phone numbers to digits with country code (e.g. 218912345678). */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 10) d = `218${d.slice(1)}`; // 09xxxxxxxx
  if (/^9\d{8}$/.test(d)) d = `218${d}`;
  if (d.length < 8 || d.length > 15) throw Errors.validation('رقم الهاتف غير صالح.');
  return d;
}

export interface CustomerInput {
  name: string;
  phone1?: string | null;
  phone2?: string | null;
  nationalId?: string | null;
  cityId?: string | null;
  cityText?: string | null;
  address?: string | null;
  notes?: string | null;
  version?: number;
}

export async function findDuplicatePhones(phones: Array<string | null>, excludeId?: string) {
  const ps = phones.filter((p): p is string => !!p);
  if (!ps.length) return [];
  return prisma.customer.findMany({
    where: { deletedAt: null, mergedIntoId: null, NOT: excludeId ? { id: excludeId } : undefined, OR: [{ phone1: { in: ps } }, { phone2: { in: ps } }] },
    select: { id: true, name: true, customerCode: true, phone1: true, phone2: true },
  });
}

export async function createCustomer(actor: Actor, input: CustomerInput) {
  requirePermission(actor, 'CUSTOMERS', 'create');
  const phone1 = normalizePhone(input.phone1);
  const phone2 = normalizePhone(input.phone2);
  if (!input.name.trim()) throw Errors.validation('اسم العميل مطلوب.');
  const duplicates = await findDuplicatePhones([phone1, phone2]);
  return prisma.$transaction(async (tx) => {
    const code = await nextDocNo(tx, 'CUSTOMER', 0);
    const c = await tx.customer.create({
      data: {
        id: newId(), customerCode: code, name: input.name.trim(), phone1, phone2, phone1Last4: phone1?.slice(-4) ?? null, phone2Last4: phone2?.slice(-4) ?? null,
        nationalId: input.nationalId ?? null, cityId: input.cityId ?? null, cityText: input.cityText ?? null, address: input.address ?? null, notes: input.notes ?? null, createdById: actor.userId,
      },
    });
    await audit(tx, actor, { action: 'CREATE', module: 'CUSTOMERS', entityType: 'Customer', entityId: c.id, descriptionAr: `إضافة العميل «${c.name}» (${code})`, after: c });
    return { customer: c, duplicates };
  });
}

export async function updateCustomer(actor: Actor, id: string, input: CustomerInput) {
  requirePermission(actor, 'CUSTOMERS', 'edit');
  const phone1 = normalizePhone(input.phone1);
  const phone2 = normalizePhone(input.phone2);
  const duplicates = await findDuplicatePhones([phone1, phone2], id);
  return prisma.$transaction(async (tx) => {
    const before = await tx.customer.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw Errors.notFound('العميل');
    const r = await tx.customer.updateMany({
      where: { id, version: input.version ?? -1 },
      data: {
        name: input.name.trim(), phone1, phone2, phone1Last4: phone1?.slice(-4) ?? null, phone2Last4: phone2?.slice(-4) ?? null, nationalId: input.nationalId ?? null,
        cityId: input.cityId ?? null, cityText: input.cityText ?? null, address: input.address ?? null, notes: input.notes ?? null, version: { increment: 1 }, updatedById: actor.userId,
      },
    });
    if (!r.count) throw Errors.conflict();
    const after = await tx.customer.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: 'UPDATE', module: 'CUSTOMERS', entityType: 'Customer', entityId: id, descriptionAr: `تعديل بيانات العميل «${after.name}»`, before, after });
    return { customer: after, duplicates };
  });
}

export async function setBlocked(actor: Actor, id: string, blocked: boolean, reason: string | null) {
  requireAdmin(actor);
  if (blocked && (!reason || reason.trim().length < 3)) throw Errors.validation('اكتب سبب الحظر.');
  await prisma.$transaction(async (tx) => {
    const c = await tx.customer.update({ where: { id }, data: { isBlocked: blocked, blockedReason: blocked ? reason : null, version: { increment: 1 } } });
    await audit(tx, actor, { action: 'UPDATE', module: 'CUSTOMERS', entityType: 'Customer', entityId: id, descriptionAr: `${blocked ? 'حظر' : 'رفع الحظر عن'} العميل «${c.name}»${reason ? `: ${reason}` : ''}`, before: { isBlocked: !blocked }, after: { isBlocked: blocked } });
  });
}

// ─────────────── balances & statement ───────────────

/** Customer net balance from the ledger (USD): receivable − deposits. Positive = customer owes us. */
export async function customerLedgerBalance(db: Tx | typeof prisma, customerId: string, to?: IsoDate) {
  const ids = [await accountId(db, 'RECEIVABLE'), await accountId(db, 'CUSTOMER_DEPOSITS')];
  const r = await db.journalLine.aggregate({ where: { customerId, accountId: { in: ids }, ...(to ? { entry: { businessDate: { lte: toDbDate(to) } } } : {}) }, _sum: { debitUsd: true, creditUsd: true } });
  return dec(r._sum.debitUsd).minus(dec(r._sum.creditUsd));
}

export interface CustomerTotals { cars: number; salesUsd: string; paidUsd: string; remainingUsd: string; byCurrency: Record<Currency, { sales: string; paid: string; remaining: string }> }

export async function customerTotals(customerId: string): Promise<CustomerTotals> {
  const orders = await prisma.order.findMany({ where: { customerId, deletedAt: null }, select: { dealCurrency: true, wNet: true, wNetUsd: true, abPaid: true, acRemaining: true, salePrice: true, customerFines: true } });
  const payments = await prisma.payment.findMany({ where: { customerId, deletedAt: null }, select: { kind: true, amountUsd: true } });
  const paidUsd = sum(payments.map((p) => (p.kind === 'REFUND' ? dec(p.amountUsd).neg() : dec(p.amountUsd))));
  const byCurrency = { USD: { sales: dec(0), paid: dec(0), remaining: dec(0) }, LYD: { sales: dec(0), paid: dec(0), remaining: dec(0) } };
  for (const o of orders) {
    const b = byCurrency[o.dealCurrency];
    b.sales = b.sales.plus(dec(o.wNet));
    b.paid = b.paid.plus(dec(o.abPaid));
    if (dec(o.salePrice).gt(0)) b.remaining = b.remaining.plus(dec(o.acRemaining));
  }
  const bal = await customerLedgerBalance(prisma, customerId);
  const unsoldPaid = await unsoldOrderCredit(customerId);
  return {
    cars: orders.length,
    salesUsd: round2(sum(orders.map((o) => o.wNetUsd))).toFixed(2),
    paidUsd: round2(paidUsd).toFixed(2),
    // remaining on confirmed + unconfirmed sales = ledger balance + price of sales not yet recognized
    remainingUsd: round2(bal.plus(unsoldPaid)).toFixed(2),
    byCurrency: Object.fromEntries(Object.entries(byCurrency).map(([k, v]) => [k, { sales: v.sales.toFixed(2), paid: v.paid.toFixed(2), remaining: v.remaining.toFixed(2) }])) as CustomerTotals['byCurrency'],
  };
}

/** For orders priced but not yet sold, the price (+fines already in the ledger excluded) is owed but not yet in receivables. */
async function unsoldOrderCredit(customerId: string) {
  const o = await prisma.order.findMany({ where: { customerId, deletedAt: null, saleStatus: 'NONE', salePrice: { gt: 0 } }, select: { wNetUsd: true } });
  return sum(o.map((x) => x.wNetUsd));
}

/** Account statement from the ledger: every receivable/deposit movement with running balance (USD and/or LYD). */
export async function customerStatement(actor: Actor, customerId: string, from?: IsoDate, to?: IsoDate) {
  requirePermission(actor, 'CUSTOMERS', 'view');
  if (!hasField(actor, 'balance.view')) throw Errors.forbidden('كشف الحساب');
  return buildCustomerStatement(customerId, from, to);
}

/** Statement without permission checks — callers must authorise (staff guard above, or the customer's own portal session). */
export async function buildCustomerStatement(customerId: string, from?: IsoDate, to?: IsoDate) {
  const c = await prisma.customer.findUnique({ where: { id: customerId } });
  if (!c) throw Errors.notFound('العميل');
  const ids = [await accountId(prisma, 'RECEIVABLE'), await accountId(prisma, 'CUSTOMER_DEPOSITS')];
  const opening = from ? await customerLedgerBalance(prisma, customerId, addDays(from, -1)) : dec(0);
  const lines = await prisma.journalLine.findMany({
    where: { customerId, accountId: { in: ids }, entry: { businessDate: { ...(from ? { gte: toDbDate(from) } : {}), ...(to ? { lte: toDbDate(to) } : {}) } } },
    include: { entry: { select: { businessDate: true, descriptionAr: true, entryNo: true, kind: true, sourceType: true, postedAt: true } } },
    orderBy: [{ entry: { businessDate: 'asc' } }, { entry: { postedAt: 'asc' } }, { lineNo: 'asc' }],
  });
  // collapse internal reclassifications (deposit → receivable at sale) which net to zero for the customer
  const byEntry = new Map<string, typeof lines>();
  for (const l of lines) byEntry.set(l.entryId, [...(byEntry.get(l.entryId) ?? []), l]);
  let bal = opening;
  const orderNos = new Map((await prisma.order.findMany({ where: { customerId }, select: { id: true, orderNo: true } })).map((o) => [o.id, o.orderNo]));
  const rows: Array<{ date: string; entryNo: string; description: string; orderNo: string | null; debit: string; credit: string; balance: string; currency: Currency; original: string; reversal: boolean }> = [];
  for (const [, ls] of byEntry) {
    const dr = sum(ls.map((l) => l.debitUsd));
    const cr = sum(ls.map((l) => l.creditUsd));
    const net = dr.minus(cr);
    if (net.isZero() && ls.length > 1) continue; // internal transfer (deposit applied to receivable)
    bal = bal.plus(net);
    const l0 = ls[0]!;
    rows.push({
      date: fromDbDate(l0.entry.businessDate)!, entryNo: l0.entry.entryNo, description: l0.entry.descriptionAr, orderNo: l0.orderId ? orderNos.get(l0.orderId) ?? null : null,
      debit: net.gt(0) ? net.toFixed(2) : '0.00', credit: net.lt(0) ? net.neg().toFixed(2) : '0.00', balance: bal.toFixed(2), currency: l0.currency,
      original: sum(ls.map((l) => (dec(l.debitUsd).gt(0) ? dec(l.amountOriginal) : dec(l.amountOriginal).neg()))).abs().toFixed(2), reversal: l0.entry.kind === 'REVERSAL',
    });
  }
  return { customer: c, opening: opening.toFixed(2), closing: bal.toFixed(2), rows, ledgerBalance: (await customerLedgerBalance(prisma, customerId, to)).toFixed(2) };
}

// ─────────────── manual adjustments (P-23 / P-24) ───────────────

export async function syncAdjustment(tx: Tx, actor: Actor | null, id: string) {
  const a = await tx.customerAdjustment.findUniqueOrThrow({ where: { id }, include: { customer: true } });
  const docs: PostingDoc[] = [];
  if (!a.deletedAt) {
    const memo = `${a.kind === 'DEBIT' ? 'تسوية مدينة' : 'تسوية دائنة'} للعميل ${a.customer.name}: ${a.reason}`;
    const base = { currency: a.currency, amountOriginal: a.amount, rate: a.exchangeRate, amountLyd: a.amountLyd, memo };
    docs.push({
      businessDate: fromDbDate(a.businessDate)!, descriptionAr: memo,
      lines: a.kind === 'DEBIT'
        ? [{ account: 'RECEIVABLE', debit: a.amountUsd, customerId: a.customerId, ...base }, { account: 'OTHER_INCOME', credit: a.amountUsd, ...base }]
        : [{ account: 'EXP_OTHER', debit: a.amountUsd, ...base }, { account: 'RECEIVABLE', credit: a.amountUsd, customerId: a.customerId, ...base }],
    });
  }
  await syncSource(tx, actor, 'CUSTOMER_ADJ', id, docs);
}

export async function createAdjustment(actor: Actor, input: { customerId: string; kind: 'DEBIT' | 'CREDIT'; businessDate: IsoDate; amount: string; currency: Currency; exchangeRate?: string | null; reason: string }) {
  requireAdmin(actor);
  if (!input.reason || input.reason.trim().length < 3) throw Errors.validation('اكتب سبب التسوية.');
  assertBusinessDate(actor, input.businessDate);
  return prisma.$transaction(async (tx) => {
    const c = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!c || c.deletedAt) throw Errors.notFound('العميل');
    const rate = await resolveRate(actor, input.businessDate, input.exchangeRate, tx);
    const cv = convert(input.amount, input.currency, rate);
    if (cv.amount.lte(0)) throw Errors.validation('المبلغ يجب أن يكون أكبر من صفر.');
    const before = await customerLedgerBalance(tx, c.id);
    const a = await tx.customerAdjustment.create({
      data: { id: newId(), customerId: c.id, kind: input.kind, businessDate: toDbDate(input.businessDate), amount: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate, amountUsd: cv.amountUsd.toFixed(4), amountLyd: cv.amountLyd.toFixed(4), reason: input.reason.trim(), createdById: actor.userId },
    });
    await syncAdjustment(tx, actor, a.id);
    const after = await customerLedgerBalance(tx, c.id);
    await audit(tx, actor, { action: 'CREATE', module: 'CUSTOMERS', entityType: 'CustomerAdjustment', entityId: a.id, descriptionAr: `تسوية ${input.kind === 'DEBIT' ? 'مدينة' : 'دائنة'} على حساب «${c.name}» ${cv.amount.toFixed(2)} ${input.currency}: ${input.reason}`, before: { balanceUsd: before.toFixed(2) }, after: { balanceUsd: after.toFixed(2), adjustment: a } });
    return a;
  });
}

/** Credit note on a sold/priced order = an admin-approved discount (flows through W net, invoice and contra-revenue). */
export async function creditNote(actor: Actor, input: { orderId: string; amount: string; businessDate: IsoDate; reason: string }) {
  requireAdmin(actor);
  const { requestDiscount } = await import('./discounts.service');
  return requestDiscount(actor, { orderId: input.orderId, kind: 'FIXED', value: input.amount, reason: `إشعار دائن: ${input.reason}`, businessDate: input.businessDate });
}

// ─────────────── merge duplicates ───────────────

export async function mergeCustomers(actor: Actor, sourceId: string, targetId: string) {
  requireAdmin(actor);
  if (sourceId === targetId) throw Errors.validation('اختر عميلين مختلفين.');
  return prisma.$transaction(async (tx) => {
    const [s, t] = await Promise.all([tx.customer.findUnique({ where: { id: sourceId } }), tx.customer.findUnique({ where: { id: targetId } })]);
    if (!s || !t || s.deletedAt || t.deletedAt) throw Errors.notFound('العميل');
    const orders = await tx.order.findMany({ where: { customerId: sourceId }, select: { id: true } });
    const payments = await tx.payment.findMany({ where: { customerId: sourceId }, select: { id: true } });
    const adjs = await tx.customerAdjustment.findMany({ where: { customerId: sourceId }, select: { id: true } });
    await tx.order.updateMany({ where: { customerId: sourceId }, data: { customerId: targetId } });
    await tx.payment.updateMany({ where: { customerId: sourceId }, data: { customerId: targetId } });
    await tx.customerAdjustment.updateMany({ where: { customerId: sourceId }, data: { customerId: targetId } });
    // re-post every projection that carries the customer dimension (reversal + new posting under the target)
    const { syncPayment, syncSale, syncFine, syncOrderFx } = await import('./ledger/projections');
    for (const p of payments) await syncPayment(tx, actor, p.id);
    for (const o of orders) {
      const fines = await tx.fine.findMany({ where: { orderId: o.id }, select: { id: true } });
      for (const f of fines) await syncFine(tx, actor, f.id);
      await syncSale(tx, actor, o.id);
      await syncOrderFx(tx, actor, o.id);
    }
    for (const a of adjs) await syncAdjustment(tx, actor, a.id);
    const leftover = await customerLedgerBalance(tx, sourceId);
    if (!leftover.isZero()) throw new AppError('MERGE_LEFTOVER', 'تعذر نقل كامل الرصيد. راجع القيود اليدوية على العميل المصدر.', 409);
    await tx.customer.update({ where: { id: sourceId }, data: { mergedIntoId: targetId, deletedAt: new Date(), deletedById: actor.userId, deleteReason: `دمج في ${t.customerCode}` } });
    const moved = { orders: orders.length, payments: payments.length, adjustments: adjs.length };
    await tx.customerMerge.create({ data: { id: newId(), sourceCustomerId: sourceId, targetCustomerId: targetId, movedCounts: moved, mergedById: actor.userId } });
    await audit(tx, actor, { action: 'MERGE', module: 'CUSTOMERS', entityType: 'Customer', entityId: targetId, descriptionAr: `دمج العميل «${s.name}» (${s.customerCode}) في «${t.name}» (${t.customerCode}) — ${moved.orders} طلبية، ${moved.payments} دفعة`, before: s, after: moved });
    return moved;
  }, { timeout: 120000 });
}

// ─────────────── list ───────────────

export async function listCustomers(actor: Actor, f: { q?: string; page?: number; pageSize?: number; withBalance?: boolean; sort?: string; dir?: 'asc' | 'desc' }) {
  requirePermission(actor, 'CUSTOMERS', 'view');
  const q = f.q?.trim();
  const digits = q?.replace(/\D/g, '') ?? '';
  const where: Prisma.CustomerWhereInput = {
    deletedAt: null, mergedIntoId: null,
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { customerCode: { contains: q.toUpperCase() } }, ...(digits.length >= 3 ? [{ phone1: { contains: digits } }, { phone2: { contains: digits } }] : [])] } : {}),
  };
  const pageSize = Math.min(f.pageSize ?? 50, 200);
  const page = Math.max(f.page ?? 1, 1);
  const sortKey = ({ name: 'name', customerCode: 'customerCode', createdAt: 'createdAt' } as Record<string, string>)[f.sort ?? ''] ?? 'name';
  const [rows, total] = await Promise.all([
    prisma.customer.findMany({ where, orderBy: { [sortKey]: f.dir ?? 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.customer.count({ where }),
  ]);
  const showBal = hasField(actor, 'balance.view');
  const ids = rows.map((r) => r.id);
  const agg = ids.length ? await prisma.order.groupBy({ by: ['customerId'], where: { customerId: { in: ids }, deletedAt: null }, _count: { _all: true }, _sum: { wNetUsd: true } }) : [];
  const pays = ids.length ? await prisma.payment.groupBy({ by: ['customerId', 'kind'], where: { customerId: { in: ids }, deletedAt: null }, _sum: { amountUsd: true } }) : [];
  const enriched = await Promise.all(rows.map(async (r) => {
    const a = agg.find((x) => x.customerId === r.id);
    const paid = pays.filter((p) => p.customerId === r.id).reduce((s, p) => (p.kind === 'REFUND' ? s.minus(dec(p._sum.amountUsd)) : s.plus(dec(p._sum.amountUsd))), dec(0));
    const remaining = showBal ? (await customerLedgerBalance(prisma, r.id)).plus(await unsoldOrderCredit(r.id)) : null;
    return { ...r, cars: a?._count._all ?? 0, salesUsd: showBal ? dec(a?._sum.wNetUsd).toFixed(2) : null, paidUsd: showBal ? paid.toFixed(2) : null, remainingUsd: remaining?.toFixed(2) ?? null };
  }));
  return { rows: enriched, total, page, pageSize };
}

export async function getCustomer(actor: Actor, id: string) {
  requirePermission(actor, 'CUSTOMERS', 'view');
  const c = await prisma.customer.findUnique({ where: { id }, include: { adjustments: { where: { deletedAt: null }, orderBy: { businessDate: 'desc' } } } });
  if (!c || (c.deletedAt && !c.mergedIntoId)) throw Errors.notFound('العميل');
  const orders = await prisma.order.findMany({ where: { customerId: id, deletedAt: null }, include: { status: { select: { nameAr: true } }, container: { select: { containerNo: true } } }, orderBy: { createdAt: 'desc' } });
  const payments = await prisma.payment.findMany({ where: { customerId: id, deletedAt: null }, include: { allocations: true }, orderBy: { businessDate: 'desc' } });
  const showBal = hasField(actor, 'balance.view');
  const { redactOrder } = await import('./orders.service');
  return {
    customer: c, orders: orders.map((o) => redactOrder(actor, o)), payments: showBal ? payments : [],
    totals: showBal ? await customerTotals(id) : null, duplicates: await findDuplicatePhones([c.phone1, c.phone2], id),
    unallocated: showBal ? payments.filter((p) => p.kind === 'RECEIPT').map((p) => ({ id: p.id, receiptNo: p.receiptNo, currency: p.currency, remaining: dec(p.amount).minus(sum(p.allocations.map((a) => a.amount))).toFixed(2) })).filter((x) => dec(x.remaining).gt(0)) : [],
  };
}

export { todayTripoli };
