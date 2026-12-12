/**
 * Public website (T31): calculator price list, cars offered for sale («سوق السيارات») and requests
 * sent from the site. Every public function returns an explicitly whitelisted view — never a DB row.
 */
import type { ExpertVerdict, Prisma, WebRequestKind, WebRequestStatus } from '@prisma/client';
import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requirePermission, type Actor } from './actor';
import { getSetting, rateForDate } from './settings.service';
import { notifyPermission } from './notification.service';
import { customerVisiblePhotos } from './photos.service';
import { nextDocNo } from './sequence.service';
import { rateLimit } from './tracking.service';
import { pricingError, type WebsitePricing } from '@/domain/quote';
import { dec } from '@/domain/money';
import { fromDbDate, todayTripoli } from '@/domain/dates';
import { daysUntilArrival } from '@/domain/order-calc';
import { toWhatsAppNumber } from '@/domain/phone';

// ─────────────── calculator price list ───────────────

export async function getPricing(): Promise<WebsitePricing> {
  return getSetting<WebsitePricing>('website.pricing');
}

/** What the public calculator needs: the price list and today's LYD rate. */
export async function calculatorData() {
  return { pricing: await getPricing(), lydPerUsd: await rateForDate(todayTripoli()) };
}

export async function updatePricing(actor: Actor, value: WebsitePricing, version: number | null) {
  requirePermission(actor, 'WEBSITE', 'edit');
  const clean: WebsitePricing = {
    listDate: value.listDate, serviceFeeUsd: value.serviceFeeUsd, transferFactor: value.transferFactor, extraPerCarUsd: value.extraPerCarUsd,
    warehouses: value.warehouses.map((w) => ({ code: w.code.trim(), nameAr: w.nameAr.trim(), nameEn: (w.nameEn ?? '').trim(), threeCarUsd: w.threeCarUsd, fourCarUsd: w.fourCarUsd })),
    yards: value.yards.map((y) => ({ state: y.state.trim().toUpperCase(), stateName: y.stateName.trim(), name: y.name.trim(), warehouse: y.warehouse, towUsd: y.towUsd === null || y.towUsd === '' ? null : y.towUsd })),
  };
  const err = pricingError(clean);
  if (err) throw Errors.validation(err);
  return prisma.$transaction(async (tx) => {
    const before = await tx.setting.findUnique({ where: { key: 'website.pricing' } });
    if (before && version !== null && before.version !== version) throw Errors.conflict();
    const row = await tx.setting.upsert({
      where: { key: 'website.pricing' },
      create: { key: 'website.pricing', value: clean as unknown as Prisma.InputJsonValue, updatedById: actor.userId },
      update: { value: clean as unknown as Prisma.InputJsonValue, version: { increment: 1 }, updatedById: actor.userId },
    });
    const b = (before?.value as WebsitePricing | undefined) ?? null;
    await audit(tx, actor, {
      action: 'UPDATE', module: 'WEBSITE', entityType: 'Setting', entityId: 'website.pricing',
      descriptionAr: `تعديل أسعار حاسبة الموقع (${clean.yards.length} ساحة، ${clean.warehouses.length} مستودعات)`,
      before: b && { serviceFeeUsd: b.serviceFeeUsd, transferFactor: b.transferFactor, extraPerCarUsd: b.extraPerCarUsd, listDate: b.listDate, warehouses: b.warehouses, yardCount: b.yards.length },
      after: { serviceFeeUsd: clean.serviceFeeUsd, transferFactor: clean.transferFactor, extraPerCarUsd: clean.extraPerCarUsd, listDate: clean.listDate, warehouses: clean.warehouses, yardCount: clean.yards.length },
    });
    return { version: row.version };
  });
}

export async function pricingForStaff(actor: Actor) {
  requirePermission(actor, 'WEBSITE', 'view');
  const row = await prisma.setting.findUnique({ where: { key: 'website.pricing' } });
  return { pricing: await getPricing(), version: row?.version ?? null };
}

// ─────────────── market listings ───────────────

const ON_THE_WAY = ['PRE_SHIPPING', 'LOADED', 'IN_TRANSIT'];
const IN_LIBYA = ['ARRIVED', 'DOMESTIC', 'READY'];

export interface PublicListing {
  id: string;
  make: string | null;
  model: string | null;
  year: number;
  damage: string | null;
  auction: string | null;
  group: 'ON_THE_WAY' | 'IN_LIBYA';
  stageAr: string;
  eta: string | null;
  daysRemaining: number | null;
  priceUsd: string | null;
  note: string | null;
  verdict: ExpertVerdict | null;
  expertNote: string | null;
  photoIds: string[];
}

function stageLabel(category: string): string {
  if (category === 'PRE_SHIPPING') return 'تم الشراء — قبل الشحن';
  if (category === 'LOADED') return 'تم التحميل في الحاوية';
  if (category === 'IN_TRANSIT') return 'في البحر إلى ليبيا';
  return 'وصلت ليبيا';
}

/** Cars currently offered on the website: listed, not deleted, not sold, not delivered or cancelled. */
export async function publicListings(): Promise<PublicListing[]> {
  const rows = await prisma.order.findMany({
    where: { listedForSale: true, deletedAt: null, saleStatus: 'NONE', status: { category: { in: [...ON_THE_WAY, ...IN_LIBYA] as never[] } } },
    orderBy: { listedAt: 'desc' },
    take: 200,
    select: {
      id: true, modelYear: true, modelText: true, makeId: true, damageTypeId: true, auctionId: true, containerId: true, listingPriceUsd: true, listingNote: true,
      expertVerdict: true, expertNote: true, status: { select: { category: true } }, container: { select: { eta: true, deletedAt: true } },
    },
  });
  const ids = rows.flatMap((r) => [r.makeId, r.damageTypeId, r.auctionId]).filter((x): x is string => !!x);
  const labels = new Map((await prisma.lookupItem.findMany({ where: { id: { in: ids } }, select: { id: true, labelAr: true } })).map((l) => [l.id, l.labelAr]));
  const today = todayTripoli();
  const out: PublicListing[] = [];
  for (const r of rows) {
    const eta = r.container && !r.container.deletedAt ? fromDbDate(r.container.eta) : null;
    const photos = await customerVisiblePhotos(r.id, r.container && !r.container.deletedAt ? r.containerId : null);
    const group = IN_LIBYA.includes(r.status.category) ? 'IN_LIBYA' : 'ON_THE_WAY';
    out.push({
      id: r.id, make: labels.get(r.makeId ?? '') ?? null, model: r.modelText, year: r.modelYear, damage: labels.get(r.damageTypeId ?? '') ?? null,
      auction: labels.get(r.auctionId) ?? null, group, stageAr: stageLabel(r.status.category),
      eta: group === 'ON_THE_WAY' ? eta : null, daysRemaining: group === 'ON_THE_WAY' ? daysUntilArrival(eta, today) : null,
      priceUsd: r.listingPriceUsd ? dec(r.listingPriceUsd).toFixed(0) : null, note: r.listingNote, verdict: r.expertVerdict, expertNote: r.expertNote,
      photoIds: photos.slice(0, 8).map((p) => p.id),
    });
  }
  return out;
}

/** A listed car's photo — only customer-visible photos of a currently listed car. */
export async function listingPhoto(orderId: string, photoId: string) {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, containerId: true, deletedAt: true, listedForSale: true, saleStatus: true } });
  if (!o || o.deletedAt || !o.listedForSale || o.saleStatus !== 'NONE') throw Errors.notFound('الصورة');
  const p = (await customerVisiblePhotos(o.id, o.containerId)).find((x) => x.id === photoId);
  if (!p) throw Errors.notFound('الصورة');
  return p;
}

export async function setListing(actor: Actor, orderId: string, input: { listed: boolean; priceUsd: string | null; note: string | null; verdict: ExpertVerdict | null; expertNote: string | null; version: number }) {
  requirePermission(actor, 'WEBSITE', 'edit');
  if (input.listed && !input.priceUsd) throw Errors.validation('اكتب سعر السيارة لين طرابلس قبل عرضها في الموقع.');
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId } });
    if (!o || o.deletedAt) throw Errors.notFound('الطلبية');
    if (o.version !== input.version) throw Errors.conflict();
    if (input.listed && o.saleStatus !== 'NONE') throw Errors.validation('السيارة مباعة (تم تأكيد البيع)، فما تنعرضش في السوق.');
    const data = {
      listedForSale: input.listed, listingPriceUsd: input.priceUsd, listingNote: input.note?.trim() || null, expertVerdict: input.verdict,
      expertNote: input.expertNote?.trim() || null, listedAt: input.listed ? (o.listedForSale ? o.listedAt : new Date()) : null,
      version: { increment: 1 }, updatedById: actor.userId,
    };
    const after = await tx.order.update({ where: { id: orderId }, data });
    await audit(tx, actor, {
      action: 'UPDATE', module: 'WEBSITE', entityType: 'Order', entityId: orderId,
      descriptionAr: `${input.listed ? 'عرض' : 'إيقاف عرض'} الطلبية ${o.orderNo} في سوق الموقع`,
      before: { listedForSale: o.listedForSale, listingPriceUsd: o.listingPriceUsd, listingNote: o.listingNote, expertVerdict: o.expertVerdict, expertNote: o.expertNote },
      after: { listedForSale: after.listedForSale, listingPriceUsd: after.listingPriceUsd, listingNote: after.listingNote, expertVerdict: after.expertVerdict, expertNote: after.expertNote },
    });
    return { version: after.version };
  });
}

// ─────────────── requests from the website ───────────────

export interface NewWebRequest {
  kind: WebRequestKind;
  name: string;
  phone: string;
  message?: string | null;
  payload: Record<string, unknown>;
  orderId?: string | null;
}

const KIND_AR: Record<WebRequestKind, string> = { CALCULATOR: 'طلب من الحاسبة', FIND_CAR: 'دورلي على سيارة', LISTING: 'حجز سيارة من السوق', CONTACT: 'تواصل' };

/** Public: store a request and notify staff. Rate limited per IP; a hidden honeypot field rejects simple bots. */
export async function createWebRequest(input: NewWebRequest & { honeypot?: string | null }, ip: string | null) {
  if (input.honeypot) throw Errors.validation('تعذر إرسال الطلب.');
  const phone = input.phone.replace(/[^\d+]/g, '');
  if (!/^\+?\d{9,15}$/.test(phone)) throw Errors.validation('اكتب رقم هاتف صحيح، مثلاً 0912345678.');
  const name = input.name.trim();
  if (name.length < 2) throw Errors.validation('اكتب اسمك.');
  await rateLimit(`web-request:${ip ?? 'unknown'}`, 8, 60 * 60);
  await rateLimit(`web-request-phone:${phone}`, 5, 60 * 60);
  if (input.kind === 'LISTING') {
    const listed = await prisma.order.findFirst({ where: { id: input.orderId ?? undefined, listedForSale: true, deletedAt: null, saleStatus: 'NONE' }, select: { id: true } });
    if (!input.orderId || !listed) throw Errors.validation('السيارة لم تعد معروضة.');
  }
  const payloadSize = JSON.stringify(input.payload ?? {}).length;
  if (payloadSize > 8000) throw Errors.validation('الطلب كبير جداً.');
  return prisma.$transaction(async (tx) => {
    const requestNo = await nextDocNo(tx, 'WEB_REQUEST', Number(todayTripoli().slice(0, 4)));
    const r = await tx.webRequest.create({
      data: {
        id: newId(), requestNo, kind: input.kind, name: name.slice(0, 80), phone, message: input.message?.trim().slice(0, 1000) || null,
        payload: (input.payload ?? {}) as Prisma.InputJsonValue, orderId: input.kind === 'LISTING' ? input.orderId! : null, ip,
      },
    });
    await notifyPermission(tx, 'WEBSITE', 'view', { type: 'WEB_REQUEST', titleAr: `${KIND_AR[input.kind]} جديد (${requestNo})`, bodyAr: `${name} — ${phone}`, entityType: 'WebRequest', entityId: r.id });
    return { requestNo };
  });
}

export async function listWebRequests(actor: Actor, filter: { status?: WebRequestStatus; kind?: WebRequestKind; q?: string }) {
  requirePermission(actor, 'WEBSITE', 'view');
  const q = filter.q?.trim();
  const rows = await prisma.webRequest.findMany({
    where: {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.kind ? { kind: filter.kind } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }, { requestNo: { contains: q, mode: 'insensitive' } }] } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 300,
  });
  const orders = new Map((await prisma.order.findMany({ where: { id: { in: rows.map((r) => r.orderId).filter((x): x is string => !!x) } }, select: { id: true, orderNo: true } })).map((o) => [o.id, o.orderNo]));
  const counts = await prisma.webRequest.groupBy({ by: ['status'], _count: true });
  return {
    rows: rows.map((r) => ({ ...r, orderNo: r.orderId ? orders.get(r.orderId) ?? null : null, whatsapp: toWhatsAppNumber(r.phone) })),
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Partial<Record<WebRequestStatus, number>>,
  };
}

export async function updateWebRequest(actor: Actor, id: string, input: { status: WebRequestStatus; staffNote: string | null; version: number }) {
  requirePermission(actor, 'WEBSITE', 'edit');
  return prisma.$transaction(async (tx) => {
    const r = await tx.webRequest.findUnique({ where: { id } });
    if (!r) throw Errors.notFound('الطلب');
    if (r.version !== input.version) throw Errors.conflict();
    const after = await tx.webRequest.update({
      where: { id },
      data: { status: input.status, staffNote: input.staffNote?.trim() || null, handledById: actor.userId, handledAt: new Date(), version: { increment: 1 } },
    });
    await audit(tx, actor, { action: 'UPDATE', module: 'WEBSITE', entityType: 'WebRequest', entityId: id, descriptionAr: `تحديث طلب الموقع ${r.requestNo}`, before: { status: r.status, staffNote: r.staffNote }, after: { status: after.status, staffNote: after.staffNote } });
    return { version: after.version };
  });
}

/** Staff list of listed cars (for the website menu). */
export async function staffListings(actor: Actor) {
  requirePermission(actor, 'WEBSITE', 'view');
  return prisma.order.findMany({
    where: { listedForSale: true, deletedAt: null },
    orderBy: { listedAt: 'desc' },
    select: { id: true, orderNo: true, modelYear: true, modelText: true, listingPriceUsd: true, expertVerdict: true, listedAt: true, saleStatus: true, status: { select: { nameAr: true, category: true } } },
  });
}
