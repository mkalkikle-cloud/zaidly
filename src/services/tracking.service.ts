import { prisma } from '@/lib/db';
import { newId, newToken } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requirePermission, type Actor } from './actor';
import { customerVisiblePhotos } from './photos.service';
import { rateForDate } from './settings.service';
import { normalizeVin, daysUntilArrival } from '@/domain/order-calc';
import { dec, round2 } from '@/domain/money';
import { fromDbDate, todayTripoli } from '@/domain/dates';
import { CAR_STATUSES } from '@/domain/seed-data';

/** Fixed-window rate limiter backed by the DB (works across app instances). */
export async function rateLimit(bucket: string, max: number, windowSec: number): Promise<void> {
  const since = new Date(Date.now() - windowSec * 1000);
  const n = await prisma.rateLimitHit.count({ where: { bucket, at: { gte: since } } });
  if (n >= max) throw new AppError('RATE_LIMITED', 'محاولات كثيرة. يرجى الانتظار قليلاً ثم المحاولة مجدداً.', 429);
  await prisma.rateLimitHit.create({ data: { bucket } });
}

export interface PublicTracking {
  token: string;
  car: { make: string | null; model: string | null; year: number; vin: string; lotNo: string; auction: string | null };
  customerName: string | null;
  ports: { loading: string | null; arrival: string | null };
  container: { number: string; shippingLine: string | null; etd: string | null; eta: string | null; daysRemaining: number | null } | null;
  status: { nameAr: string; category: string; location: string | null };
  timeline: Array<{ nameAr: string; at: string; location: string | null; note: string | null }>;
  stages: Array<{ key: string; labelAr: string; done: boolean; current: boolean }>;
  money: null | { currency: string; total: string | null; paid: string | null; remaining: string | null; fines: string | null; approxOther: { currency: string; remaining: string } | null };
  photos: Array<{ id: string; stage: string; isMain: boolean }>;
  contact: { phones: string[]; whatsapp: string; nameAr: string };
}

const STAGES: Array<{ key: string; labelAr: string; cats: string[] }> = [
  { key: 'PURCHASED', labelAr: 'تم الشراء', cats: ['PRE_SHIPPING'] },
  { key: 'LOADED', labelAr: 'تم التحميل', cats: ['LOADED'] },
  { key: 'IN_TRANSIT', labelAr: 'في الطريق إلى ليبيا', cats: ['IN_TRANSIT'] },
  { key: 'ARRIVED', labelAr: 'وصلت', cats: ['ARRIVED'] },
  { key: 'DOMESTIC', labelAr: 'شحن داخلي', cats: ['DOMESTIC'] },
  { key: 'READY', labelAr: 'جاهزة للتسليم', cats: ['READY'] },
  { key: 'DELIVERED', labelAr: 'تم الاستلام', cats: ['DELIVERED'] },
];
const CAT_ORDER = ['PRE_SHIPPING', 'LOADED', 'IN_TRANSIT', 'ARRIVED', 'DOMESTIC', 'READY', 'DELIVERED'];

/**
 * Whitelisted public view of an order. NEVER returns cost, profit, supplier prices, internal notes or other customers' data.
 * Every field below is explicitly chosen; nothing is spread from the DB row.
 */
export async function publicTracking(token: string, meta: { ip: string | null; userAgent: string | null; via?: 'TOKEN' | 'VIN_LOOKUP' }): Promise<PublicTracking | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const o = await prisma.order.findUnique({
    where: { trackingToken: token },
    select: {
      id: true, deletedAt: true, trackingEnabled: true, trackingHidePrice: true, trackingHideBalance: true, vin: true, lotNo: true, modelYear: true, modelText: true, makeId: true, auctionId: true,
      portOfArrivalId: true, currentLocationText: true, dealCurrency: true, salePrice: true, wNet: true, abPaid: true, acRemaining: true, customerFines: true, containerId: true,
      customer: { select: { name: true } },
      status: { select: { nameAr: true, category: true } },
      container: { select: { containerNo: true, etd: true, eta: true, portOfLoadingId: true, portOfArrivalId: true, deletedAt: true, shippingLine: { select: { name: true } } } },
      statusHistory: { where: { deletedAt: null, visibleToCustomer: true }, orderBy: { businessAt: 'asc' }, select: { businessAt: true, locationText: true, note: true, status: { select: { nameAr: true, category: true } } } },
    },
  });
  if (!o || o.deletedAt || !o.trackingEnabled) return null;
  await prisma.trackingView.create({ data: { id: newId(), orderId: o.id, via: meta.via ?? 'TOKEN', ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) ?? null } });
  const container = o.container && !o.container.deletedAt ? o.container : null;
  const labels = new Map((await prisma.lookupItem.findMany({ where: { id: { in: [o.makeId, o.auctionId, o.portOfArrivalId, container?.portOfLoadingId, container?.portOfArrivalId].filter((x): x is string => !!x) } }, select: { id: true, labelAr: true } })).map((l) => [l.id, l.labelAr]));
  const company = (await prisma.setting.findUnique({ where: { key: 'company.profile' } }))?.value as { phones?: string[]; whatsapp?: string; nameAr?: string } | undefined;
  const curIdx = CAT_ORDER.indexOf(o.status.category);
  const photos = await customerVisiblePhotos(o.id, container ? o.containerId : null);
  let money: PublicTracking['money'] = null;
  if (!o.trackingHideBalance || !o.trackingHidePrice) {
    const rate = dec(await rateForDate(todayTripoli()));
    const priced = dec(o.salePrice).gt(0);
    const other = o.dealCurrency === 'USD' ? 'LYD' : 'USD';
    money = {
      currency: o.dealCurrency,
      total: o.trackingHidePrice || !priced ? null : dec(o.wNet).plus(dec(o.customerFines)).toFixed(2),
      paid: o.trackingHideBalance ? null : dec(o.abPaid).toFixed(2),
      remaining: o.trackingHideBalance || !priced ? null : dec(o.acRemaining).toFixed(2),
      fines: o.trackingHideBalance || dec(o.customerFines).isZero() ? null : dec(o.customerFines).toFixed(2),
      approxOther: o.trackingHideBalance || !priced ? null : { currency: other, remaining: (other === 'LYD' ? round2(dec(o.acRemaining).times(rate)) : round2(dec(o.acRemaining).div(rate))).toFixed(2) },
    };
  }
  return {
    token,
    car: { make: labels.get(o.makeId ?? '') ?? null, model: o.modelText, year: o.modelYear, vin: o.vin, lotNo: o.lotNo, auction: labels.get(o.auctionId) ?? null },
    customerName: o.customer?.name ?? null,
    ports: { loading: labels.get(container?.portOfLoadingId ?? '') ?? null, arrival: labels.get(o.portOfArrivalId ?? container?.portOfArrivalId ?? '') ?? null },
    container: container ? { number: container.containerNo, shippingLine: container.shippingLine?.name ?? null, etd: fromDbDate(container.etd), eta: fromDbDate(container.eta), daysRemaining: daysUntilArrival(fromDbDate(container.eta), todayTripoli()) } : null,
    status: { nameAr: o.status.nameAr, category: o.status.category, location: o.currentLocationText },
    timeline: o.statusHistory.map((h) => ({ nameAr: h.status.nameAr, at: h.businessAt.toISOString(), location: h.locationText, note: h.note })),
    stages: o.status.category === 'CANCELLED' ? [] : STAGES.map((s) => { const i = CAT_ORDER.indexOf(s.cats[0]!); return { key: s.key, labelAr: s.labelAr, done: i < curIdx, current: i === curIdx }; }),
    money,
    photos: photos.map((p) => ({ id: p.id, stage: p.stage, isMain: p.isMain })),
    contact: { phones: company?.phones ?? [], whatsapp: company?.whatsapp ?? '', nameAr: company?.nameAr ?? 'فورزا كارز' },
  };
}

/** VIN + last 4 digits of a registered phone → token. Generic error; rate limited per IP and per VIN. */
export async function lookupByVin(vinRaw: string, last4: string, ip: string | null): Promise<string> {
  const vin = normalizeVin(vinRaw);
  await rateLimit(`track-ip:${ip ?? 'unknown'}`, 5, 15 * 60);
  await rateLimit(`track-vin:${vin}`, 5, 15 * 60);
  const fail = async () => {
    await prisma.trackingLookupAttempt.create({ data: { id: newId(), ip: ip ?? 'unknown', vin, success: false } });
    return new AppError('NOT_FOUND', 'لم نتمكن من العثور على سيارة بهذه البيانات. تأكد من رقم الشاصي وآخر 4 أرقام من الهاتف المسجل.', 404);
  };
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || !/^\d{4}$/.test(last4)) throw await fail();
  const o = await prisma.order.findFirst({ where: { vin, deletedAt: null, trackingEnabled: true }, orderBy: { createdAt: 'desc' }, select: { trackingToken: true, customer: { select: { phone1Last4: true, phone2Last4: true } } } });
  if (!o || !o.customer || (o.customer.phone1Last4 !== last4 && o.customer.phone2Last4 !== last4)) throw await fail();
  await prisma.trackingLookupAttempt.create({ data: { id: newId(), ip: ip ?? 'unknown', vin, success: true } });
  return o.trackingToken;
}

/** Serve a photo to the public page only if it belongs to the order (or its container) and is visible. */
export async function publicPhoto(token: string, photoId: string) {
  const o = await prisma.order.findUnique({ where: { trackingToken: token }, select: { id: true, containerId: true, deletedAt: true, trackingEnabled: true } });
  if (!o || o.deletedAt || !o.trackingEnabled) throw Errors.notFound('الصورة');
  const allowed = await customerVisiblePhotos(o.id, o.containerId);
  const p = allowed.find((x) => x.id === photoId);
  if (!p) throw Errors.notFound('الصورة');
  return p;
}

export async function setTracking(actor: Actor, orderId: string, input: { enabled?: boolean; hidePrice?: boolean; hideBalance?: boolean; regenerate?: boolean }) {
  requirePermission(actor, 'TRACKING', 'edit');
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    const data = {
      ...(input.enabled !== undefined ? { trackingEnabled: input.enabled } : {}),
      ...(input.hidePrice !== undefined ? { trackingHidePrice: input.hidePrice } : {}),
      ...(input.hideBalance !== undefined ? { trackingHideBalance: input.hideBalance } : {}),
      ...(input.regenerate ? { trackingToken: newToken() } : {}),
    };
    const after = await tx.order.update({ where: { id: orderId }, data });
    await audit(tx, actor, { action: 'TRACKING_LINK', module: 'TRACKING', entityType: 'Order', entityId: orderId, descriptionAr: `${input.regenerate ? 'إعادة توليد رابط التتبع' : 'تعديل إعدادات رابط التتبع'} للطلبية ${o.orderNo}`, before: { trackingEnabled: o.trackingEnabled, trackingHidePrice: o.trackingHidePrice, trackingHideBalance: o.trackingHideBalance }, after: { trackingEnabled: after.trackingEnabled, trackingHidePrice: after.trackingHidePrice, trackingHideBalance: after.trackingHideBalance, regenerated: !!input.regenerate } });
    return { token: after.trackingToken, enabled: after.trackingEnabled, hidePrice: after.trackingHidePrice, hideBalance: after.trackingHideBalance };
  });
}

export async function trackingViews(actor: Actor, orderId: string) {
  requirePermission(actor, 'TRACKING', 'view');
  return prisma.trackingView.findMany({ where: { orderId }, orderBy: { at: 'desc' }, take: 100 });
}

export async function shareTracking(actor: Actor, orderId: string) {
  requirePermission(actor, 'TRACKING', 'view');
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { customer: true } });
  const { trackingUrl, whatsappLink } = await import('./pdf/documents.service');
  const url = trackingUrl(o.trackingToken);
  await audit(prisma, actor, { action: 'TRACKING_LINK', module: 'TRACKING', entityType: 'Order', entityId: orderId, descriptionAr: `إرسال رابط التتبع للعميل — ${o.orderNo}` });
  return { url, whatsapp: whatsappLink(o.customer?.phone1, `مرحباً ${o.customer?.name ?? ''}،\nيمكنك متابعة سيارتك (VIN ${o.vin}) من فورزا كارز عبر الرابط:\n${url}`) };
}

export { CAR_STATUSES };
