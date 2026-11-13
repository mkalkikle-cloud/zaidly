import type { Currency, PaymentKind } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasField, requirePermission, type Actor } from './actor';
import { nextDocNo } from './sequence.service';
import { convert, dec, round2, sum, type Dec } from '@/domain/money';
import { fromDbDate, toDbDate, yearOf, type IsoDate } from '@/domain/dates';
import { assertBusinessDate, resolveRate } from './settings.service';
import { getCashAccount } from './treasury.service';
import { syncPayment } from './ledger/projections';
import { recalcOrder } from './orders.service';

export interface PaymentInput {
  kind?: PaymentKind;
  customerId: string;
  orderId?: string | null;
  businessDate: IsoDate;
  amount: string;
  currency: Currency;
  exchangeRate?: string | null;
  paymentMethodId?: string | null;
  cashAccountId: string;
  notes?: string | null;
  version?: number;
}

function inDealCurrency(dealCurrency: Currency, cv: { amount: Dec; currency: Currency; amountUsd: Dec; amountLyd: Dec }): Dec {
  if (cv.currency === dealCurrency) return cv.amount;
  return dealCurrency === 'USD' ? cv.amountUsd : cv.amountLyd;
}

async function validate(tx: Tx, actor: Actor, input: PaymentInput, excludePaymentId?: string) {
  const c = await tx.customer.findUnique({ where: { id: input.customerId } });
  if (!c || c.deletedAt) throw Errors.notFound('العميل');
  const ca = await getCashAccount(tx, input.cashAccountId);
  if (ca.currency !== input.currency) throw Errors.validation(`عملة الخزينة «${ca.nameAr}» هي ${ca.currency === 'USD' ? 'الدولار' : 'الدينار'}. اختر خزينة بنفس عملة الدفعة.`);
  const order = input.orderId ? await tx.order.findUnique({ where: { id: input.orderId } }) : null;
  if (input.orderId && (!order || order.deletedAt)) throw Errors.notFound('الطلبية');
  if (order && order.customerId !== input.customerId) throw Errors.validation('الطلبية لا تخص هذا العميل.');
  const rate = await resolveRate(actor, input.businessDate, input.exchangeRate, tx);
  const cv = convert(input.amount, input.currency, rate);
  if (cv.amount.lte(0)) throw Errors.validation('المبلغ يجب أن يكون أكبر من صفر.');
  if ((input.kind ?? 'RECEIPT') === 'REFUND') {
    if (order) {
      const paid = dec(order.abPaid).plus(excludePaymentId ? dec(0) : 0);
      const thisDeal = inDealCurrency(order.dealCurrency, cv);
      if (thisDeal.gt(paid)) throw Errors.validation(`مبلغ الردّ أكبر من المدفوع على الطلبية (${paid.toFixed(2)} ${order.dealCurrency}).`);
    } else {
      const { customerLedgerBalance } = await import('./customers.service');
      const credit = (await customerLedgerBalance(tx, c.id)).neg();
      if (cv.amountUsd.gt(credit.plus(dec('0.01')))) throw Errors.validation(`مبلغ الردّ أكبر من رصيد العميل الدائن (${credit.toFixed(2)} $).`);
    }
    const { balanceNative } = await import('./accounting/engine');
    const bal = await balanceNative(tx, { cashAccountId: ca.id, accountIds: [ca.glAccountId] }, ca.currency);
    if (bal.native.lt(cv.amount)) throw new AppError('INSUFFICIENT', `الرصيد غير كافٍ في «${ca.nameAr}».`, 422);
  }
  return { customer: c, order, rate, cv };
}

export async function createPayment(actor: Actor, input: PaymentInput) {
  requirePermission(actor, 'PAYMENTS', 'create');
  if (!hasField(actor, 'balance.view')) throw Errors.forbidden('تسجيل الدفعات');
  assertBusinessDate(actor, input.businessDate, 'تاريخ الدفعة');
  return prisma.$transaction(async (tx) => {
    const v = await validate(tx, actor, input);
    const id = newId();
    const receiptNo = await nextDocNo(tx, 'RECEIPT', yearOf(input.businessDate));
    const kind = input.kind ?? 'RECEIPT';
    const deal = v.order ? inDealCurrency(v.order.dealCurrency, v.cv) : null;
    const p = await tx.payment.create({
      data: {
        id, receiptNo, customerId: input.customerId, orderId: input.orderId ?? null, kind, businessDate: toDbDate(input.businessDate), amount: v.cv.amount.toFixed(4), currency: input.currency,
        exchangeRate: v.rate, amountUsd: v.cv.amountUsd.toFixed(4), amountLyd: v.cv.amountLyd.toFixed(4), amountInDealCurrency: deal?.toFixed(4) ?? null,
        paymentMethodId: input.paymentMethodId ?? null, cashAccountId: input.cashAccountId, notes: input.notes ?? null, createdById: actor.userId,
      },
    });
    if (v.order && kind === 'RECEIPT') {
      await tx.paymentAllocation.create({ data: { id: newId(), paymentId: id, orderId: v.order.id, amount: v.cv.amount.toFixed(4), amountUsd: v.cv.amountUsd.toFixed(4), amountLyd: v.cv.amountLyd.toFixed(4), amountInDealCurrency: deal!.toFixed(4), businessDate: toDbDate(input.businessDate) } });
    }
    await syncPayment(tx, actor, id);
    if (v.order) await recalcOrder(tx, actor, v.order.id);
    await audit(tx, actor, {
      action: 'CREATE', module: 'PAYMENTS', entityType: 'Payment', entityId: id,
      descriptionAr: `${kind === 'REFUND' ? 'ردّ مبلغ' : 'دفعة'} ${v.cv.amount.toFixed(2)} ${input.currency} — ${v.customer.name}${v.order ? ` — ${v.order.orderNo}` : ' (غير مخصصة)'} — إيصال ${receiptNo}`, after: p,
    });
    return p;
  });
}

export async function updatePayment(actor: Actor, id: string, input: PaymentInput) {
  requirePermission(actor, 'PAYMENTS', 'edit');
  return prisma.$transaction(async (tx) => {
    const before = await tx.payment.findUnique({ where: { id }, include: { allocations: true } });
    if (!before || before.deletedAt) throw Errors.notFound('الدفعة');
    if (fromDbDate(before.businessDate) !== input.businessDate) assertBusinessDate(actor, input.businessDate, 'تاريخ الدفعة');
    if (before.allocations.length > 1 || (before.allocations.length === 1 && before.allocations[0]!.orderId !== before.orderId)) {
      throw Errors.validation('هذه الدفعة موزعة على أكثر من طلبية. احذف التخصيصات أولاً أو سجّل دفعة جديدة.');
    }
    const v = await validate(tx, actor, { ...input, kind: before.kind }, id);
    const deal = v.order ? inDealCurrency(v.order.dealCurrency, v.cv) : null;
    const r = await tx.payment.updateMany({
      where: { id, version: input.version ?? -1, deletedAt: null },
      data: {
        customerId: input.customerId, orderId: input.orderId ?? null, businessDate: toDbDate(input.businessDate), amount: v.cv.amount.toFixed(4), currency: input.currency, exchangeRate: v.rate,
        amountUsd: v.cv.amountUsd.toFixed(4), amountLyd: v.cv.amountLyd.toFixed(4), amountInDealCurrency: deal?.toFixed(4) ?? null, paymentMethodId: input.paymentMethodId ?? null,
        cashAccountId: input.cashAccountId, notes: input.notes ?? null, version: { increment: 1 }, updatedById: actor.userId,
      },
    });
    if (!r.count) throw Errors.conflict();
    await tx.paymentAllocation.deleteMany({ where: { paymentId: id } });
    if (v.order && before.kind === 'RECEIPT') {
      await tx.paymentAllocation.create({ data: { id: newId(), paymentId: id, orderId: v.order.id, amount: v.cv.amount.toFixed(4), amountUsd: v.cv.amountUsd.toFixed(4), amountLyd: v.cv.amountLyd.toFixed(4), amountInDealCurrency: deal!.toFixed(4), businessDate: toDbDate(input.businessDate) } });
    }
    await syncPayment(tx, actor, id);
    const affected = new Set([before.orderId, input.orderId ?? null, ...before.allocations.map((a) => a.orderId)].filter((x): x is string => !!x));
    for (const o of affected) await recalcOrder(tx, actor, o);
    const after = await tx.payment.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: 'UPDATE', module: 'PAYMENTS', entityType: 'Payment', entityId: id, descriptionAr: `تعديل الدفعة ${before.receiptNo}`, before, after });
    if (fromDbDate(before.businessDate) !== input.businessDate) await audit(tx, actor, { action: 'DATE_CHANGE', module: 'PAYMENTS', entityType: 'Payment', entityId: id, descriptionAr: `تغيير تاريخ الدفعة ${before.receiptNo} من ${fromDbDate(before.businessDate)} إلى ${input.businessDate}` });
    return after;
  });
}

/** Allocate part of an unallocated customer credit to one of the customer's orders. */
export async function allocatePayment(actor: Actor, input: { paymentId: string; orderId: string; amount: string; businessDate: IsoDate }) {
  requirePermission(actor, 'PAYMENTS', 'edit');
  assertBusinessDate(actor, input.businessDate);
  return prisma.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id: input.paymentId }, include: { allocations: true } });
    if (!p || p.deletedAt || p.kind !== 'RECEIPT') throw Errors.notFound('الدفعة');
    const o = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!o || o.deletedAt || o.customerId !== p.customerId) throw Errors.validation('الطلبية لا تخص عميل هذه الدفعة.');
    if (input.businessDate < fromDbDate(p.businessDate)!) throw Errors.validation('تاريخ التخصيص قبل تاريخ الدفعة.');
    const amt = round2(input.amount);
    const remaining = dec(p.amount).minus(sum(p.allocations.map((a) => a.amount)));
    if (amt.lte(0) || amt.gt(remaining)) throw Errors.validation(`المبلغ يتجاوز الرصيد غير المخصص (${remaining.toFixed(2)} ${p.currency}).`);
    const rate = dec(p.exchangeRate);
    const usd = amt.eq(remaining) ? dec(p.amountUsd).minus(sum(p.allocations.map((a) => a.amountUsd))) : p.currency === 'USD' ? amt : round2(amt.div(rate));
    const lyd = p.currency === 'LYD' ? amt : round2(amt.times(rate));
    const deal = o.dealCurrency === p.currency ? amt : o.dealCurrency === 'USD' ? usd : lyd;
    await tx.paymentAllocation.create({ data: { id: newId(), paymentId: p.id, orderId: o.id, amount: amt.toFixed(4), amountUsd: usd.toFixed(4), amountLyd: lyd.toFixed(4), amountInDealCurrency: deal.toFixed(4), businessDate: toDbDate(input.businessDate) } });
    await syncPayment(tx, actor, p.id);
    await recalcOrder(tx, actor, o.id);
    await audit(tx, actor, { action: 'UPDATE', module: 'PAYMENTS', entityType: 'Payment', entityId: p.id, descriptionAr: `تخصيص ${amt.toFixed(2)} ${p.currency} من الإيصال ${p.receiptNo} للطلبية ${o.orderNo}` });
  });
}

export async function listPayments(actor: Actor, f: { q?: string; customerId?: string; orderId?: string; from?: IsoDate; to?: IsoDate; page?: number; pageSize?: number }) {
  requirePermission(actor, 'PAYMENTS', 'view');
  if (!hasField(actor, 'balance.view')) throw Errors.forbidden();
  const where = {
    deletedAt: null,
    ...(f.customerId ? { customerId: f.customerId } : {}),
    ...(f.orderId ? { OR: [{ orderId: f.orderId }, { allocations: { some: { orderId: f.orderId } } }] } : {}),
    ...(f.from || f.to ? { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } : {}),
    ...(f.q ? { OR: [{ receiptNo: { contains: f.q.toUpperCase() } }, { customer: { name: { contains: f.q, mode: 'insensitive' as const } } }] } : {}),
  };
  const pageSize = Math.min(f.pageSize ?? 50, 200);
  const page = Math.max(f.page ?? 1, 1);
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({ where, include: { customer: { select: { id: true, name: true } }, allocations: { include: { order: { select: { id: true, orderNo: true } } } } }, orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.payment.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}
