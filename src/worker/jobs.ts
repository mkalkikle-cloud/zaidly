import { prisma } from '@/lib/db';
import { SYSTEM_ACTOR } from '@/services/actor';
import { notifyAdmins, notifyPermission } from '@/services/notification.service';
import { trialBalance } from '@/services/accounting/engine';
import { addUsBusinessDays, todayTripoli, toDbDate, addDays } from '@/domain/dates';
import { getSetting, holidaySet } from '@/services/settings.service';
import { dec } from '@/domain/money';

/** Periodic alerts (deduped per day via notification dedupeKey). */
export async function runAlerts(): Promise<Record<string, number>> {
  const today = todayTripoli();
  const out: Record<string, number> = {};
  const warnDays = await getSetting<number>('alerts.auctionDeadlineWarnDays');
  const soon = addUsBusinessDays(today, warnDays, await holidaySet());
  const awaiting = await prisma.order.findMany({ where: { deletedAt: null, status: { systemKey: 'AWAITING_AUCTION_PAYMENT' }, adAuctionDeadline: { lte: toDbDate(soon) } }, select: { id: true, orderNo: true, adAuctionDeadline: true } });
  out.auction = 0;
  for (const o of awaiting) {
    const overdue = o.adAuctionDeadline < toDbDate(today);
    out.auction += await notifyPermission(prisma, 'ORDERS', 'edit', {
      type: overdue ? 'AUCTION_OVERDUE' : 'AUCTION_DUE', titleAr: overdue ? 'تجاوز موعد دفع المزاد' : 'موعد دفع المزاد يقترب',
      bodyAr: `${o.orderNo}: آخر موعد ${o.adAuctionDeadline.toISOString().slice(0, 10)}${overdue ? ' — خطر غرامة تأخير المزاد' : ''}`, entityType: 'Order', entityId: o.id, dedupeKey: `auction:${o.id}:${today}`,
    });
  }
  const etaDays = await getSetting<number>('alerts.etaDays');
  const arrivedIds = (await prisma.lookupItem.findMany({ where: { listType: 'CONTAINER_STATUS', code: { in: ['ARRIVED', 'UNLOADED'] } } })).map((s) => s.id);
  const arriving = await prisma.container.findMany({ where: { deletedAt: null, eta: { gte: toDbDate(today), lte: toDbDate(addDays(today, etaDays)) }, statusId: { notIn: arrivedIds } } });
  out.eta = 0;
  for (const c of arriving) out.eta += await notifyPermission(prisma, 'CONTAINERS', 'view', { type: 'ETA_SOON', titleAr: 'حاوية تصل قريباً', bodyAr: `الحاوية ${c.containerNo} تصل ${c.eta!.toISOString().slice(0, 10)} (${c.carCount} سيارة)`, entityType: 'Container', entityId: c.id, dedupeKey: `eta:${c.id}:${c.eta!.toISOString().slice(0, 10)}` });
  const overdueDays = await getSetting<number>('alerts.overdueBalanceDays');
  const overdue = await prisma.order.findMany({ where: { deletedAt: null, saleStatus: 'CONFIRMED', acRemaining: { gt: 0 }, saleBusinessDate: { lt: toDbDate(addDays(today, -overdueDays)) } }, select: { id: true, orderNo: true, acRemaining: true, dealCurrency: true, customer: { select: { name: true } } } });
  out.overdue = 0;
  for (const o of overdue) out.overdue += await notifyPermission(prisma, 'PAYMENTS', 'create', { type: 'BALANCE_OVERDUE', titleAr: 'رصيد عميل متأخر', bodyAr: `${o.customer?.name}: ${dec(o.acRemaining).toFixed(2)} ${o.dealCurrency} على ${o.orderNo}`, entityType: 'Order', entityId: o.id, dedupeKey: `overdue:${o.id}:${today.slice(0, 7)}-w${Math.ceil(Number(today.slice(8)) / 7)}` });
  const tb = await trialBalance(prisma);
  if (!tb.balanced) await notifyAdmins(prisma, { type: 'TRIAL_UNBALANCED', titleAr: 'تنبيه: ميزان المراجعة غير متوازن', bodyAr: `مدين ${tb.totalDebit} ≠ دائن ${tb.totalCredit}. راجع سجل العمليات فوراً.`, dedupeKey: `tb:${today}` });
  out.tbBalanced = tb.balanced ? 1 : 0;
  return out;
}

export async function housekeeping() {
  await prisma.idempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 48 * 3600 * 1000) } } });
  await prisma.rateLimitHit.deleteMany({ where: { at: { lt: new Date(Date.now() - 24 * 3600 * 1000) } } });
  await prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date(Date.now() - 7 * 86400000) } }, { revokedAt: { lt: new Date(Date.now() - 30 * 86400000) } }] } });
}

export { SYSTEM_ACTOR };
