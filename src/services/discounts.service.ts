import type { DiscountKind } from '@prisma/client';
import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasField, requirePermission, type Actor } from './actor';
import { dec, round2, sum } from '@/domain/money';
import { toDbDate, todayTripoli, type IsoDate } from '@/domain/dates';
import { assertBusinessDate } from './settings.service';
import { recalcOrder } from './orders.service';
import { notifyPermission } from './notification.service';

/**
 * Discount request: within the role's limit → approved immediately; above → PENDING until an approver decides.
 * Unapproved discounts never affect any total (recalcOrder only reads APPROVED).
 */
export async function requestDiscount(actor: Actor, input: { orderId: string; kind: DiscountKind; value: string; reason: string; businessDate?: IsoDate }) {
  requirePermission(actor, 'DISCOUNTS', 'create');
  if (!hasField(actor, 'balance.view')) throw Errors.forbidden('الخصومات');
  if (!input.reason || input.reason.trim().length < 3) throw Errors.validation('اكتب سبب الخصم.');
  const date = input.businessDate ?? todayTripoli();
  assertBusinessDate(actor, date);
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!o || o.deletedAt) throw Errors.notFound('الطلبية');
    const W = dec(o.salePrice);
    if (W.lte(0)) throw Errors.validation('حدد سعر البيع أولاً.');
    const v = dec(input.value);
    if (v.lte(0)) throw Errors.validation('قيمة الخصم يجب أن تكون أكبر من صفر.');
    if (input.kind === 'PERCENT' && v.gt(100)) throw Errors.validation('النسبة لا تتجاوز 100%.');
    const amount = input.kind === 'PERCENT' ? round2(W.times(v).div(100)) : round2(v);
    const existing = await tx.discount.findMany({ where: { orderId: o.id, deletedAt: null, status: { in: ['APPROVED', 'PENDING'] } } });
    if (sum(existing.map((d) => d.amount)).plus(amount).gt(W)) throw Errors.validation('مجموع الخصومات يتجاوز سعر البيع.');
    const rate = dec(o.saleRateSnapshot ?? '1');
    const amountUsd = o.dealCurrency === 'USD' ? amount : round2(amount.div(rate));
    const auto = amountUsd.lte(dec(actor.discountLimitUsd)) || actor.permissions.has('DISCOUNTS:approve');
    const d = await tx.discount.create({
      data: {
        id: newId(), orderId: o.id, kind: input.kind, value: v.toFixed(6), amount: amount.toFixed(4), amountUsd: amountUsd.toFixed(4), reason: input.reason.trim(), businessDate: toDbDate(date),
        status: auto ? 'APPROVED' : 'PENDING', requestedById: actor.userId, decidedById: auto ? actor.userId : null, decidedAt: auto ? new Date() : null,
        decisionNote: auto ? 'ضمن حد الصلاحية' : null, createdById: actor.userId,
      },
    });
    if (auto) await recalcOrder(tx, actor, o.id);
    else {
      await notifyPermission(tx, 'DISCOUNTS', 'approve', {
        type: 'DISCOUNT_PENDING', titleAr: 'خصم بانتظار الاعتماد', bodyAr: `${actor.fullName} طلب خصم ${amount.toFixed(2)} ${o.dealCurrency} على ${o.orderNo}: ${input.reason}`, entityType: 'Discount', entityId: d.id,
      });
    }
    await audit(tx, actor, { action: 'CREATE', module: 'DISCOUNTS', entityType: 'Discount', entityId: d.id, descriptionAr: `${auto ? 'خصم معتمد' : 'طلب خصم'} ${amount.toFixed(2)} ${o.dealCurrency} على ${o.orderNo}: ${input.reason}`, after: d });
    return d;
  });
}

export async function decideDiscount(actor: Actor, id: string, approve: boolean, note: string | null) {
  requirePermission(actor, 'DISCOUNTS', 'approve');
  return prisma.$transaction(async (tx) => {
    const d = await tx.discount.findUnique({ where: { id }, include: { order: true } });
    if (!d || d.deletedAt) throw Errors.notFound('الخصم');
    if (d.status !== 'PENDING') throw Errors.validation('تم البت في هذا الخصم مسبقاً.');
    const after = await tx.discount.update({ where: { id }, data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: actor.userId, decidedAt: new Date(), decisionNote: note, version: { increment: 1 } } });
    if (approve) await recalcOrder(tx, actor, d.orderId);
    if (d.requestedById) {
      const { notifyUsers } = await import('./notification.service');
      await notifyUsers(tx, [d.requestedById], { type: 'DISCOUNT_DECIDED', titleAr: approve ? 'تم اعتماد الخصم' : 'تم رفض الخصم', bodyAr: `${d.order.orderNo}: ${dec(d.amount).toFixed(2)} ${d.order.dealCurrency}${note ? ` — ${note}` : ''}`, entityType: 'Order', entityId: d.orderId });
    }
    await audit(tx, actor, { action: approve ? 'APPROVE' : 'REJECT', module: 'DISCOUNTS', entityType: 'Discount', entityId: id, descriptionAr: `${approve ? 'اعتماد' : 'رفض'} خصم ${dec(d.amount).toFixed(2)} على ${d.order.orderNo}${note ? `: ${note}` : ''}`, before: d, after });
    return after;
  });
}

export async function listDiscounts(actor: Actor, f: { status?: 'PENDING' | 'APPROVED' | 'REJECTED' }) {
  requirePermission(actor, 'DISCOUNTS', 'view');
  return prisma.discount.findMany({ where: { deletedAt: null, ...(f.status ? { status: f.status } : {}) }, include: { order: { select: { id: true, orderNo: true, dealCurrency: true, salePrice: true, customer: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' }, take: 500 });
}
