import type { ChargedTo, Currency, Settlement } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasField, requireAdmin, requirePermission, type Actor } from './actor';
import { convert, dec } from '@/domain/money';
import { fromDbDate, toDbDate, todayTripoli, type IsoDate } from '@/domain/dates';
import { assertBusinessDate, resolveRate } from './settings.service';
import { syncFine } from './ledger/projections';
import { recalcOrder } from './orders.service';

export interface FineInput {
  orderId?: string | null;
  containerId?: string | null;
  fineTypeId: string;
  businessDate: IsoDate;
  amount: string;
  currency: Currency;
  exchangeRate?: string | null;
  chargedTo: ChargedTo;
  settlement: Settlement;
  supplierId?: string | null;
  cashAccountId?: string | null;
  attachmentId?: string | null;
  note?: string | null;
  version?: number;
}

async function validate(tx: Tx, actor: Actor, i: FineInput) {
  if (!i.orderId && !i.containerId) throw Errors.validation('حدد السيارة أو الحاوية.');
  if (!i.orderId && i.chargedTo === 'CUSTOMER') throw Errors.validation('غرامات الحاوية تُحمّل على الشركة فقط. لتحميل غرامة على عميل اخترها على سيارته.');
  if (i.chargedTo === 'COMPANY' && !hasField(actor, 'cost.view')) throw Errors.forbidden('غرامات الشركة');
  if (i.chargedTo === 'CUSTOMER' && !hasField(actor, 'balance.view')) throw Errors.forbidden('غرامات العملاء');
  const type = await tx.lookupItem.findFirst({ where: { id: i.fineTypeId, listType: 'FINE_TYPE' } });
  if (!type) throw Errors.validation('نوع الغرامة غير صالح.');
  const order = i.orderId ? await tx.order.findUnique({ where: { id: i.orderId } }) : null;
  if (i.orderId && (!order || order.deletedAt)) throw Errors.notFound('الطلبية');
  if (i.chargedTo === 'CUSTOMER' && !order?.customerId) throw Errors.validation('لا يوجد عميل على هذه السيارة.');
  const container = i.containerId ? await tx.container.findUnique({ where: { id: i.containerId } }) : null;
  if (i.containerId && (!container || container.deletedAt)) throw Errors.notFound('الحاوية');
  if (i.chargedTo === 'COMPANY') {
    if (i.settlement === 'PAYABLE' && !i.supplierId) throw Errors.validation('اختر الجهة المستحقة للغرامة (المورد) أو اختر الدفع من خزينة.');
    if (i.settlement === 'CASH' && !i.cashAccountId) throw Errors.validation('اختر الخزينة.');
  }
  const rate = await resolveRate(actor, i.businessDate, i.exchangeRate, tx);
  const cv = convert(i.amount, i.currency, rate);
  if (cv.amount.lte(0)) throw Errors.validation('المبلغ يجب أن يكون أكبر من صفر.');
  return { order, container, type, rate, cv };
}

async function afterChange(tx: Tx, actor: Actor, f: { id: string; orderId: string | null; containerId: string | null }, prev?: { orderId: string | null; containerId: string | null }) {
  await syncFine(tx, actor, f.id);
  const { reallocateContainer } = await import('./containers.service');
  const containers = new Set([f.orderId ? null : f.containerId, prev && !prev.orderId ? prev.containerId : null].filter((x): x is string => !!x));
  for (const c of containers) await reallocateContainer(tx, actor, c);
  const orders = new Set([f.orderId, prev?.orderId].filter((x): x is string => !!x));
  for (const o of orders) await recalcOrder(tx, actor, o);
}

export async function createFine(actor: Actor, input: FineInput) {
  requirePermission(actor, 'FINES', 'create');
  assertBusinessDate(actor, input.businessDate);
  return prisma.$transaction(async (tx) => {
    const v = await validate(tx, actor, input);
    const f = await tx.fine.create({
      data: {
        id: newId(), orderId: input.orderId ?? null, containerId: input.orderId ? (input.containerId ?? null) : input.containerId!, fineTypeId: input.fineTypeId, businessDate: toDbDate(input.businessDate),
        amount: v.cv.amount.toFixed(4), currency: input.currency, exchangeRate: v.rate, amountUsd: v.cv.amountUsd.toFixed(4), amountLyd: v.cv.amountLyd.toFixed(4), chargedTo: input.chargedTo,
        settlement: input.chargedTo === 'COMPANY' ? input.settlement : 'PAYABLE', supplierId: input.chargedTo === 'COMPANY' && input.settlement === 'PAYABLE' ? input.supplierId ?? null : null,
        cashAccountId: input.chargedTo === 'COMPANY' && input.settlement === 'CASH' ? input.cashAccountId ?? null : null, attachmentId: input.attachmentId ?? null, note: input.note ?? null, createdById: actor.userId,
      },
    });
    await afterChange(tx, actor, f);
    await audit(tx, actor, { action: 'CREATE', module: 'FINES', entityType: 'Fine', entityId: f.id, descriptionAr: `غرامة «${v.type.labelAr}» ${v.cv.amount.toFixed(2)} ${input.currency} على ${input.chargedTo === 'COMPANY' ? 'الشركة' : 'العميل'} — ${v.order?.orderNo ?? v.container?.containerNo}`, after: f });
    return f;
  });
}

export async function updateFine(actor: Actor, id: string, input: FineInput) {
  requirePermission(actor, 'FINES', 'edit');
  return prisma.$transaction(async (tx) => {
    const before = await tx.fine.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw Errors.notFound('الغرامة');
    if (before.status === 'WAIVED') throw Errors.validation('لا يمكن تعديل غرامة معفاة.');
    if (fromDbDate(before.businessDate) !== input.businessDate) assertBusinessDate(actor, input.businessDate);
    const v = await validate(tx, actor, input);
    const r = await tx.fine.updateMany({
      where: { id, version: input.version ?? -1 },
      data: {
        orderId: input.orderId ?? null, containerId: input.orderId ? (input.containerId ?? null) : input.containerId!, fineTypeId: input.fineTypeId, businessDate: toDbDate(input.businessDate),
        amount: v.cv.amount.toFixed(4), currency: input.currency, exchangeRate: v.rate, amountUsd: v.cv.amountUsd.toFixed(4), amountLyd: v.cv.amountLyd.toFixed(4), chargedTo: input.chargedTo,
        settlement: input.chargedTo === 'COMPANY' ? input.settlement : 'PAYABLE', supplierId: input.chargedTo === 'COMPANY' && input.settlement === 'PAYABLE' ? input.supplierId ?? null : null,
        cashAccountId: input.chargedTo === 'COMPANY' && input.settlement === 'CASH' ? input.cashAccountId ?? null : null, attachmentId: input.attachmentId ?? null, note: input.note ?? null,
        version: { increment: 1 }, updatedById: actor.userId,
      },
    });
    if (!r.count) throw Errors.conflict();
    const after = await tx.fine.findUniqueOrThrow({ where: { id } });
    await afterChange(tx, actor, after, before);
    await audit(tx, actor, { action: 'UPDATE', module: 'FINES', entityType: 'Fine', entityId: id, descriptionAr: 'تعديل غرامة', before, after });
    return after;
  });
}

/** Waive: admin only, reason required, accounting reversed. */
export async function waiveFine(actor: Actor, id: string, reason: string) {
  requireAdmin(actor);
  if (!reason || reason.trim().length < 3) throw Errors.validation('اكتب سبب الإعفاء.');
  return prisma.$transaction(async (tx) => {
    const f = await tx.fine.findUnique({ where: { id } });
    if (!f || f.deletedAt) throw Errors.notFound('الغرامة');
    if (f.status === 'WAIVED') throw Errors.validation('الغرامة معفاة مسبقاً.');
    const after = await tx.fine.update({ where: { id }, data: { status: 'WAIVED', waivedById: actor.userId, waiveReason: reason.trim(), version: { increment: 1 } } });
    await afterChange(tx, actor, after);
    await audit(tx, actor, { action: 'WAIVE', module: 'FINES', entityType: 'Fine', entityId: id, descriptionAr: `إعفاء من غرامة ${dec(f.amount).toFixed(2)} ${f.currency}: ${reason}`, before: f, after });
    return after;
  });
}

export async function markFinePaid(actor: Actor, id: string, paid: boolean) {
  requirePermission(actor, 'FINES', 'edit');
  return prisma.$transaction(async (tx) => {
    const f = await tx.fine.findUnique({ where: { id } });
    if (!f || f.deletedAt || f.status === 'WAIVED') throw Errors.notFound('الغرامة');
    const after = await tx.fine.update({ where: { id }, data: { status: paid ? 'PAID' : 'PENDING', version: { increment: 1 } } });
    await audit(tx, actor, { action: 'UPDATE', module: 'FINES', entityType: 'Fine', entityId: id, descriptionAr: `تعليم الغرامة ${paid ? 'مدفوعة' : 'غير مدفوعة'}`, before: { status: f.status }, after: { status: after.status } });
    return after;
  });
}

export async function listFines(actor: Actor, f: { status?: 'PENDING' | 'PAID' | 'WAIVED'; chargedTo?: ChargedTo }) {
  requirePermission(actor, 'FINES', 'view');
  const showCompany = hasField(actor, 'cost.view');
  const showCustomer = hasField(actor, 'balance.view');
  const allowed: ChargedTo[] = [...(showCompany ? ['COMPANY' as const] : []), ...(showCustomer ? ['CUSTOMER' as const] : [])];
  return prisma.fine.findMany({
    where: { deletedAt: null, chargedTo: f.chargedTo && allowed.includes(f.chargedTo) ? f.chargedTo : { in: allowed }, ...(f.status ? { status: f.status } : {}) },
    include: { order: { select: { id: true, orderNo: true, customer: { select: { name: true } } } }, container: { select: { id: true, containerNo: true } } },
    orderBy: { businessDate: 'desc' }, take: 1000,
  });
}

/** Cars past their auction payment deadline and still awaiting payment → risk of late fees (prompt §9). */
export async function auctionLateFeeRisk() {
  return prisma.order.findMany({
    where: { deletedAt: null, status: { systemKey: 'AWAITING_AUCTION_PAYMENT' }, adAuctionDeadline: { lt: toDbDate(todayTripoli()) } },
    select: { id: true, orderNo: true, vin: true, lotNo: true, adAuctionDeadline: true },
    orderBy: { adAuctionDeadline: 'asc' },
  });
}
