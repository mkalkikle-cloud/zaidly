import type { Prisma, StatusCategory } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { hasCapability, requirePermission, type Actor } from './actor';
import { addDays, diffDays, fromDbDate, toDbDate, todayTripoli, type IsoDate } from '@/domain/dates';
import { dec } from '@/domain/money';
import { DEFAULT_SETTINGS, LIST_TYPES, type ListType } from '@/domain/seed-data';

type Db = Tx | typeof prisma;

// ─────────────── key/value settings ───────────────

export async function getSetting<T>(key: string, db: Db = prisma): Promise<T> {
  const s = await db.setting.findUnique({ where: { key } });
  return (s?.value ?? DEFAULT_SETTINGS[key]) as T;
}

export async function getSettingsMap(db: Db = prisma): Promise<Record<string, unknown>> {
  const rows = await db.setting.findMany();
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

const EDITABLE: Record<string, (v: unknown) => string | null> = {
  'customs.rate': (v) => (typeof v === 'string' && /^\d+(\.\d{1,6})?$/.test(v) && dec(v).gte(0) && dec(v).lte(5) ? null : 'نسبة الجمارك غير صالحة (مثال 0.20 = 20%)'),
  'auction.deadlineBusinessDays': (v) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 60 ? null : 'عدد أيام غير صالح'),
  'alerts.etaDays': (v) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 90 ? null : 'قيمة غير صالحة'),
  'alerts.overdueBalanceDays': (v) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 365 ? null : 'قيمة غير صالحة'),
  'alerts.auctionDeadlineWarnDays': (v) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10 ? null : 'قيمة غير صالحة'),
  'sale.recognitionPoint': (v) => (v === 'ON_CONFIRM' || v === 'ON_DELIVERY' ? null : 'قيمة غير صالحة'),
  'company.profile': (v) => (typeof v === 'object' && v !== null && typeof (v as { nameAr?: unknown }).nameAr === 'string' ? null : 'بيانات الشركة غير صالحة'),
  'backup.schedule': (v) => {
    const o = v as { cron?: string; keepDaily?: number; keepMonthly?: number };
    return typeof o?.cron === 'string' && /^[\d*/,\- ]+$/.test(o.cron) && o.cron.trim().split(/\s+/).length === 5 && Number.isInteger(o.keepDaily) && Number.isInteger(o.keepMonthly) ? null : 'جدول النسخ غير صالح';
  },
};

export async function updateSetting(actor: Actor, key: string, value: unknown) {
  requirePermission(actor, 'SETTINGS', 'edit');
  const validate = EDITABLE[key];
  if (!validate) throw Errors.validation('إعداد غير معروف.');
  const err = validate(value);
  if (err) throw Errors.validation(err);
  if (key === 'backup.schedule' && !actor.isAdmin) throw Errors.forbidden();
  await prisma.$transaction(async (tx) => {
    const before = await tx.setting.findUnique({ where: { key } });
    await tx.setting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue, updatedById: actor.userId },
      update: { value: value as Prisma.InputJsonValue, version: { increment: 1 }, updatedById: actor.userId },
    });
    await audit(tx, actor, { action: 'UPDATE', module: 'SETTINGS', entityType: 'Setting', entityId: key, descriptionAr: `تعديل الإعداد «${key}»`, before: before?.value ?? null, after: value });
  });
}

// ─────────────── exchange rates ───────────────

/** Rate effective on a business date (latest effectiveDate ≤ date; falls back to the earliest rate). */
export async function rateForDate(date: IsoDate, db: Db = prisma): Promise<string> {
  const r =
    (await db.exchangeRate.findFirst({ where: { deletedAt: null, effectiveDate: { lte: toDbDate(date) } }, orderBy: { effectiveDate: 'desc' } })) ??
    (await db.exchangeRate.findFirst({ where: { deletedAt: null }, orderBy: { effectiveDate: 'asc' } }));
  if (!r) return String(DEFAULT_SETTINGS['rates.defaultLydPerUsd']);
  return r.rate.toString();
}

export async function todayRate(db: Db = prisma): Promise<string> {
  return rateForDate(todayTripoli(), db);
}

export async function listRates() {
  return prisma.exchangeRate.findMany({ where: { deletedAt: null }, orderBy: { effectiveDate: 'desc' }, take: 500 });
}

/**
 * Add/replace the rate for a date. Never touches any past transaction — each transaction stores its own snapshot.
 */
export async function setRate(actor: Actor, input: { effectiveDate: IsoDate; rate: string; note?: string | null }) {
  requirePermission(actor, 'SETTINGS', 'edit');
  if (!/^\d+(\.\d{1,6})?$/.test(input.rate) || dec(input.rate).lte(0)) throw Errors.validation('سعر صرف غير صالح.');
  return prisma.$transaction(async (tx) => {
    const existing = await tx.exchangeRate.findFirst({ where: { effectiveDate: toDbDate(input.effectiveDate), deletedAt: null } });
    if (existing) {
      const r = await tx.exchangeRate.update({ where: { id: existing.id }, data: { rate: input.rate, note: input.note ?? null, version: { increment: 1 }, updatedById: actor.userId } });
      await audit(tx, actor, { action: 'UPDATE', module: 'SETTINGS', entityType: 'ExchangeRate', entityId: r.id, descriptionAr: `تعديل سعر الصرف بتاريخ ${input.effectiveDate} إلى ${input.rate}`, before: existing, after: r });
      return r;
    }
    const r = await tx.exchangeRate.create({ data: { id: newId(), effectiveDate: toDbDate(input.effectiveDate), rate: input.rate, note: input.note ?? null, createdById: actor.userId } });
    await audit(tx, actor, { action: 'CREATE', module: 'SETTINGS', entityType: 'ExchangeRate', entityId: r.id, descriptionAr: `إضافة سعر صرف ${input.rate} د.ل/$ بتاريخ ${input.effectiveDate}`, after: r });
    return r;
  });
}

/** Resolve the rate to use for a transaction: client value only if allowed (rate.edit), else the date's rate. */
export async function resolveRate(actor: Actor, date: IsoDate, requested: string | null | undefined, db: Db = prisma): Promise<string> {
  const def = await rateForDate(date, db);
  if (!requested || dec(requested).eq(dec(def))) return def;
  if (!actor.fields.has('rate.edit')) throw new AppError('RATE_LOCKED', 'ليست لديك صلاحية تعديل سعر الصرف. سيتم استخدام سعر اليوم.', 403);
  if (dec(requested).lte(0)) throw Errors.validation('سعر صرف غير صالح.');
  return requested;
}

// ─────────────── business date window (D-29) ───────────────

export function assertBusinessDate(actor: Actor, date: IsoDate, label = 'التاريخ'): void {
  if (hasCapability(actor, 'date.change_any')) return;
  const today = todayTripoli();
  const back = diffDays(date, today);
  const fwd = diffDays(today, date);
  if (back > actor.dateWindowBack || fwd > actor.dateWindowForward) {
    const min = addDays(today, -actor.dateWindowBack);
    const max = addDays(today, actor.dateWindowForward);
    throw new AppError('DATE_WINDOW', `${label} خارج النطاق المسموح لك (${fromIso(min)} – ${fromIso(max)}). تغيير التواريخ خارج هذا النطاق للمدير فقط.`, 403);
  }
}
function fromIso(d: IsoDate) {
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
}

// ─────────────── lookup lists ───────────────

export async function listItems(listType: ListType, opts: { includeInactive?: boolean; parentId?: string } = {}) {
  return prisma.lookupItem.findMany({
    where: { listType, deletedAt: null, ...(opts.includeInactive ? {} : { isActive: true }), ...(opts.parentId ? { parentId: opts.parentId } : {}) },
    orderBy: [{ sortOrder: 'asc' }, { labelAr: 'asc' }],
  });
}

export async function allLists() {
  const items = await prisma.lookupItem.findMany({ where: { deletedAt: null }, orderBy: [{ listType: 'asc' }, { sortOrder: 'asc' }, { labelAr: 'asc' }] });
  const out: Record<string, typeof items> = {};
  for (const i of items) (out[i.listType] ??= []).push(i);
  return out;
}

export async function upsertItem(actor: Actor, input: { id?: string; listType: ListType; labelAr: string; code?: string | null; parentId?: string | null; sortOrder?: number; isActive?: boolean; glAccountId?: string | null; version?: number }) {
  requirePermission(actor, 'SETTINGS', 'edit');
  if (!Object.values(LIST_TYPES).includes(input.listType)) throw Errors.validation('قائمة غير معروفة.');
  const label = input.labelAr.trim();
  if (!label) throw Errors.validation('الاسم مطلوب.');
  if (input.listType === 'MODEL' && !input.parentId) throw Errors.validation('اختر الماركة للموديل.');
  if (input.listType === 'EXPENSE_CATEGORY' && !input.id && !input.glAccountId) {
    const other = await prisma.account.findUniqueOrThrow({ where: { systemKey: 'EXP_OTHER' } });
    input.glAccountId = other.id;
  }
  if (input.glAccountId) {
    const acc = await prisma.account.findUnique({ where: { id: input.glAccountId } });
    if (!acc || !acc.isPostable || acc.type !== 'EXPENSE') throw Errors.validation('الحساب المحاسبي المختار يجب أن يكون حساب مصروفات قابلاً للترحيل.');
  }
  const dup = await prisma.lookupItem.findFirst({ where: { listType: input.listType, labelAr: label, parentId: input.parentId ?? null, deletedAt: null, NOT: input.id ? { id: input.id } : undefined } });
  if (dup) throw Errors.validation('هذا العنصر موجود مسبقاً في القائمة.');
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      const before = await tx.lookupItem.findUnique({ where: { id: input.id } });
      if (!before) throw Errors.notFound('العنصر');
      const r = await tx.lookupItem.updateMany({
        where: { id: input.id, version: input.version ?? before.version },
        data: { labelAr: label, sortOrder: input.sortOrder ?? before.sortOrder, isActive: input.isActive ?? before.isActive, glAccountId: input.glAccountId ?? before.glAccountId, parentId: input.parentId ?? before.parentId, version: { increment: 1 }, updatedById: actor.userId },
      });
      if (!r.count) throw Errors.conflict();
      const after = await tx.lookupItem.findUniqueOrThrow({ where: { id: input.id } });
      await audit(tx, actor, { action: 'UPDATE', module: 'SETTINGS', entityType: 'LookupItem', entityId: input.id, descriptionAr: `تعديل عنصر «${label}» في قائمة ${input.listType}`, before, after });
      return after;
    }
    const max = await tx.lookupItem.aggregate({ where: { listType: input.listType }, _max: { sortOrder: true } });
    const item = await tx.lookupItem.create({
      data: { id: newId(), listType: input.listType, labelAr: label, code: input.code ?? null, parentId: input.parentId ?? null, sortOrder: input.sortOrder ?? (max._max.sortOrder ?? 0) + 10, glAccountId: input.glAccountId ?? null, createdById: actor.userId },
    });
    if (input.listType === 'CONTAINER_STATUS') await tx.containerStatusMap.create({ data: { containerStatusId: item.id, carStatusId: null } });
    await audit(tx, actor, { action: 'CREATE', module: 'SETTINGS', entityType: 'LookupItem', entityId: item.id, descriptionAr: `إضافة «${label}» إلى قائمة ${input.listType}`, after: item });
    return item;
  });
}

// ─────────────── car statuses ───────────────

export async function listStatuses(includeInactive = false) {
  return prisma.carStatus.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: { sortOrder: 'asc' } });
}

export async function upsertStatus(actor: Actor, input: { id?: string; nameAr: string; category: StatusCategory; sortOrder: number; isActive?: boolean; version?: number }) {
  requirePermission(actor, 'SETTINGS', 'edit');
  const name = input.nameAr.trim();
  if (!name) throw Errors.validation('اسم الحالة مطلوب.');
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      const before = await tx.carStatus.findUnique({ where: { id: input.id } });
      if (!before) throw Errors.notFound('الحالة');
      if (before.systemKey && input.category !== before.category) throw Errors.validation('لا يمكن تغيير تصنيف الحالات الأساسية (يمكن تغيير الاسم فقط).');
      if (before.systemKey && input.isActive === false) throw Errors.validation('لا يمكن إيقاف الحالات الأساسية.');
      const r = await tx.carStatus.updateMany({ where: { id: input.id, version: input.version ?? before.version }, data: { nameAr: name, category: input.category, sortOrder: input.sortOrder, isActive: input.isActive ?? before.isActive, version: { increment: 1 }, updatedById: actor.userId } });
      if (!r.count) throw Errors.conflict();
      const after = await tx.carStatus.findUniqueOrThrow({ where: { id: input.id } });
      await audit(tx, actor, { action: 'UPDATE', module: 'SETTINGS', entityType: 'CarStatus', entityId: input.id, descriptionAr: `تعديل الحالة «${before.nameAr}»`, before, after });
      return after;
    }
    const s = await tx.carStatus.create({ data: { id: newId(), nameAr: name, category: input.category, sortOrder: input.sortOrder, createdById: actor.userId } });
    await audit(tx, actor, { action: 'CREATE', module: 'SETTINGS', entityType: 'CarStatus', entityId: s.id, descriptionAr: `إضافة حالة سيارة جديدة «${name}»`, after: s });
    return s;
  });
}

export async function setCascade(actor: Actor, containerStatusId: string, carStatusId: string | null) {
  requirePermission(actor, 'SETTINGS', 'edit');
  await prisma.$transaction(async (tx) => {
    await tx.containerStatusMap.upsert({ where: { containerStatusId }, create: { containerStatusId, carStatusId }, update: { carStatusId } });
    await audit(tx, actor, { action: 'UPDATE', module: 'SETTINGS', entityType: 'ContainerStatusMap', entityId: containerStatusId, descriptionAr: 'تعديل ربط حالة الحاوية بحالة السيارات', after: { carStatusId } });
  });
}

export async function statusBySystemKey(key: string, db: Db = prisma) {
  return db.carStatus.findUniqueOrThrow({ where: { systemKey: key } });
}

// ─────────────── US holidays ───────────────

export async function holidaySet(db: Db = prisma): Promise<Set<IsoDate>> {
  const rows = await db.usHoliday.findMany();
  return new Set(rows.map((r) => fromDbDate(r.date)!));
}

export async function setHoliday(actor: Actor, date: IsoDate, name: string | null) {
  requirePermission(actor, 'SETTINGS', 'edit');
  if (name === null) await prisma.usHoliday.delete({ where: { date: toDbDate(date) } }).catch(() => undefined);
  else await prisma.usHoliday.upsert({ where: { date: toDbDate(date) }, create: { date: toDbDate(date), name }, update: { name } });
  await audit(prisma, actor, { action: name ? 'CREATE' : 'DELETE', module: 'SETTINGS', entityType: 'UsHoliday', entityId: date, descriptionAr: `${name ? 'إضافة' : 'حذف'} عطلة أمريكية ${date}` });
}
