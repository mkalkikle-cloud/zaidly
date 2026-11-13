import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasCapability, requirePermission, type Actor } from './actor';
import { assertBusinessDate, getSetting } from './settings.service';
import { dateInTz, type IsoDate } from '@/domain/dates';
import { dec } from '@/domain/money';
import { notifyPermission } from './notification.service';

export interface StatusChangeInput {
  statusId: string;
  businessAt: string; // ISO datetime
  locationText?: string | null;
  note?: string | null;
  visibleToCustomer?: boolean;
  confirmBackward?: boolean;
  overrideReason?: string | null;
}

/** Current status = the latest history entry by business time (so admin date edits stay consistent). */
async function refreshCurrentStatus(tx: Tx, orderId: string) {
  const last = await tx.statusHistory.findFirst({ where: { orderId, deletedAt: null }, orderBy: [{ businessAt: 'desc' }, { createdAt: 'desc' }], include: { status: true } });
  if (!last) return;
  const loc = await tx.statusHistory.findFirst({ where: { orderId, deletedAt: null, locationText: { not: null } }, orderBy: [{ businessAt: 'desc' }, { createdAt: 'desc' }] });
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  const cancelled = last.status.category === 'CANCELLED';
  if (!cancelled && !o.vinActive) {
    const dup = await tx.order.findFirst({ where: { vin: o.vin, vinActive: true, deletedAt: null, NOT: { id: orderId } } });
    if (dup) throw new AppError('VIN_TAKEN', `لا يمكن إعادة تفعيل الطلبية: رقم الشاصي مستخدم في الطلبية ${dup.orderNo}.`, 409);
  }
  await tx.order.update({ where: { id: orderId }, data: { statusId: last.statusId, currentLocationText: loc?.locationText ?? null, vinActive: !cancelled } });
}

function tripoliDate(iso: string): IsoDate {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw Errors.validation('تاريخ/وقت غير صالح.');
  return dateInTz(d);
}

/** Apply one status change to one order (used by the single and the cascade paths). */
async function applyChange(tx: Tx, actor: Actor, orderId: string, input: StatusChangeInput, source: 'MANUAL' | 'CASCADE') {
  const o = await tx.order.findUnique({ where: { id: orderId }, include: { status: true } });
  if (!o || o.deletedAt) throw Errors.notFound('الطلبية');
  const target = await tx.carStatus.findUnique({ where: { id: input.statusId } });
  if (!target || !target.isActive) throw Errors.validation('الحالة غير صالحة.');
  if (target.id === o.statusId && source === 'CASCADE') return null;
  const backward = target.sortOrder < o.status.sortOrder;
  if (backward && source === 'MANUAL') {
    if (!input.confirmBackward) throw new AppError('BACKWARD', `تنبيه: الانتقال من «${o.status.nameAr}» إلى «${target.nameAr}» رجوع لمرحلة سابقة. أكد العملية.`, 409, { needsConfirm: true });
    if (!actor.isAdmin) throw new AppError('BACKWARD_ADMIN', 'الرجوع لمرحلة سابقة يتطلب صلاحية المدير.', 403);
    if (!input.overrideReason || input.overrideReason.trim().length < 3) throw Errors.validation('اكتب سبب الرجوع لمرحلة سابقة.');
  }
  if (target.systemKey === 'DELIVERED') {
    const recognition = await getSetting<string>('sale.recognitionPoint', tx);
    if (recognition === 'ON_DELIVERY' && o.saleStatus !== 'CONFIRMED') {
      if (!o.customerId || dec(o.salePrice).lte(0)) throw Errors.validation('حدد العميل وسعر البيع قبل التسليم.');
      await tx.order.update({ where: { id: orderId }, data: { saleStatus: 'CONFIRMED', saleBusinessDate: new Date(`${tripoliDate(input.businessAt)}T00:00:00Z`) } });
    }
    const fresh = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (dec(fresh.salePrice).gt(0) && dec(fresh.acRemaining).gt(0)) {
      if (!actor.isAdmin || !input.overrideReason || input.overrideReason.trim().length < 3) {
        throw new AppError('BALANCE_DUE', `لا يمكن تسليم السيارة وعلى العميل مبلغ متبقٍ (${dec(fresh.acRemaining).toFixed(2)} ${fresh.dealCurrency}). يتطلب تجاوز المدير مع كتابة السبب.`, 409, { needsOverride: true });
      }
      await audit(tx, actor, { action: 'OVERRIDE', module: 'ORDERS', entityType: 'Order', entityId: orderId, descriptionAr: `تجاوز: تسليم ${o.orderNo} مع رصيد متبقٍ ${dec(fresh.acRemaining).toFixed(2)} ${fresh.dealCurrency}. السبب: ${input.overrideReason}` });
    }
  }
  if (target.category === 'CANCELLED' && o.saleStatus === 'CONFIRMED') {
    throw new AppError('SOLD', 'البيع مؤكد. ألغِ البيع أولاً (يعكس الإيراد والتكلفة) ثم غيّر الحالة إلى ملغاة/مرتجعة.', 409);
  }
  const h = await tx.statusHistory.create({
    data: {
      id: newId(), orderId, statusId: target.id, locationText: input.locationText ?? null, businessAt: new Date(input.businessAt), userId: actor.userId, note: input.note ?? null,
      visibleToCustomer: input.visibleToCustomer ?? true, source, overrideReason: input.overrideReason ?? null, createdById: actor.userId,
    },
  });
  await refreshCurrentStatus(tx, orderId);
  if (target.systemKey === 'DELIVERED') {
    const { recalcOrder } = await import('./orders.service');
    await recalcOrder(tx, actor, orderId);
  }
  await audit(tx, actor, {
    action: 'STATUS_CHANGE', module: 'ORDERS', entityType: 'Order', entityId: orderId,
    descriptionAr: `${source === 'CASCADE' ? '(تلقائي من الحاوية) ' : ''}تغيير حالة ${o.orderNo} من «${o.status.nameAr}» إلى «${target.nameAr}»${input.locationText ? ` — ${input.locationText}` : ''}`,
    before: { statusId: o.statusId }, after: { statusId: target.id, historyId: h.id },
  });
  return h;
}

export async function changeStatus(actor: Actor, orderId: string, input: StatusChangeInput) {
  requirePermission(actor, 'ORDERS', 'edit');
  assertBusinessDate(actor, tripoliDate(input.businessAt), 'تاريخ الحالة');
  return prisma.$transaction((tx) => applyChange(tx, actor, orderId, input, 'MANUAL'));
}

/** Bulk status change for selected cars (e.g. a whole container). */
export async function bulkChangeStatus(actor: Actor, orderIds: string[], input: StatusChangeInput) {
  requirePermission(actor, 'ORDERS', 'edit');
  assertBusinessDate(actor, tripoliDate(input.businessAt), 'تاريخ الحالة');
  return prisma.$transaction(async (tx) => {
    let n = 0;
    for (const id of orderIds) if (await applyChange(tx, actor, id, { ...input, confirmBackward: false }, 'CASCADE')) n++;
    return { updated: n };
  }, { timeout: 120000 });
}

export async function updateHistoryEntry(actor: Actor, id: string, input: { businessAt: string; locationText: string | null; note: string | null; visibleToCustomer: boolean; version: number; reason?: string | null }) {
  requirePermission(actor, 'ORDERS', 'edit');
  return prisma.$transaction(async (tx) => {
    const before = await tx.statusHistory.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw Errors.notFound('سجل الحالة');
    const dateChanged = before.businessAt.getTime() !== new Date(input.businessAt).getTime();
    if (dateChanged) {
      if (!hasCapability(actor, 'date.change_any')) assertBusinessDate(actor, tripoliDate(input.businessAt), 'تاريخ الحالة');
      if (!input.reason || input.reason.trim().length < 3) throw Errors.validation('اكتب سبب تغيير التاريخ.');
    }
    const r = await tx.statusHistory.updateMany({ where: { id, version: input.version }, data: { businessAt: new Date(input.businessAt), locationText: input.locationText, note: input.note, visibleToCustomer: input.visibleToCustomer, version: { increment: 1 }, updatedById: actor.userId } });
    if (!r.count) throw Errors.conflict();
    await refreshCurrentStatus(tx, before.orderId);
    const after = await tx.statusHistory.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: dateChanged ? 'DATE_CHANGE' : 'UPDATE', module: 'ORDERS', entityType: 'StatusHistory', entityId: id, descriptionAr: dateChanged ? `تغيير تاريخ حالة: ${input.reason}` : 'تعديل سجل حالة', before, after });
    return after;
  });
}

// ─────────────── container status & cascade ───────────────

export async function previewCascade(containerId: string, containerStatusId: string) {
  const map = await prisma.containerStatusMap.findUnique({ where: { containerStatusId }, include: { carStatus: true } });
  if (!map?.carStatus) return { target: null, cars: [] };
  const cars = await prisma.order.findMany({ where: { containerId, deletedAt: null }, include: { status: true }, orderBy: { orderNo: 'asc' } });
  return {
    target: { id: map.carStatus.id, nameAr: map.carStatus.nameAr },
    cars: cars.filter((c) => c.status.sortOrder < map.carStatus!.sortOrder && c.status.category !== 'CANCELLED').map((c) => ({ id: c.id, orderNo: c.orderNo, from: c.status.nameAr })),
  };
}

export async function changeContainerStatus(actor: Actor, containerId: string, input: { statusId: string; version: number; cascade: boolean; businessAt: string; locationText?: string | null; note?: string | null; visibleToCustomer?: boolean }) {
  requirePermission(actor, 'CONTAINERS', 'edit');
  assertBusinessDate(actor, tripoliDate(input.businessAt), 'تاريخ الحالة');
  return prisma.$transaction(async (tx) => {
    const c = await tx.container.findUnique({ where: { id: containerId } });
    if (!c || c.deletedAt) throw Errors.notFound('الحاوية');
    const status = await tx.lookupItem.findFirst({ where: { id: input.statusId, listType: 'CONTAINER_STATUS' } });
    if (!status) throw Errors.validation('حالة غير صالحة.');
    const r = await tx.container.updateMany({ where: { id: containerId, version: input.version }, data: { statusId: input.statusId, version: { increment: 1 }, updatedById: actor.userId } });
    if (!r.count) throw Errors.conflict();
    const old = await tx.lookupItem.findUnique({ where: { id: c.statusId } });
    await audit(tx, actor, { action: 'STATUS_CHANGE', module: 'CONTAINERS', entityType: 'Container', entityId: containerId, descriptionAr: `تغيير حالة الحاوية ${c.containerNo} من «${old?.labelAr}» إلى «${status.labelAr}»`, before: { statusId: c.statusId }, after: { statusId: input.statusId } });
    let updated = 0;
    if (input.cascade) {
      if (!actor.permissions.has('ORDERS:edit')) throw Errors.forbidden('تحديث حالات السيارات');
      const map = await tx.containerStatusMap.findUnique({ where: { containerStatusId: input.statusId }, include: { carStatus: true } });
      if (map?.carStatus) {
        const cars = await tx.order.findMany({ where: { containerId, deletedAt: null }, include: { status: true } });
        for (const car of cars) {
          if (car.status.sortOrder >= map.carStatus.sortOrder || car.status.category === 'CANCELLED') continue;
          await applyChange(tx, actor, car.id, { statusId: map.carStatus.id, businessAt: input.businessAt, locationText: input.locationText ?? null, note: input.note ?? `تحديث تلقائي من حالة الحاوية ${c.containerNo}`, visibleToCustomer: input.visibleToCustomer ?? true }, 'CASCADE');
          updated++;
        }
      }
    }
    if (status.code === 'ARRIVED' || status.code === 'UNLOADED') {
      await notifyPermission(tx, 'ORDERS', 'view', { type: 'CONTAINER_ARRIVED', titleAr: 'وصول حاوية', bodyAr: `الحاوية ${c.containerNo} أصبحت «${status.labelAr}».`, entityType: 'Container', entityId: containerId, dedupeKey: `arrived:${containerId}:${status.code}` });
    }
    return { updated };
  }, { timeout: 120000 });
}
