/**
 * Public cost calculator (website, T31). Pure and isomorphic: the same code runs in the
 * browser for instant results and on the server in tests.
 *
 * total = (bid + auction fees + towing + ocean share + extra per car) × transferFactor + service fee
 * The transfer commission («عمولة الحوالة») applies to every amount except Zaidly's service fee (owner, 11/12/2026).
 */
import { auctionFees, type Auction, type FeeLine } from './auction-fees';
import { dec, round2, type DecimalLike } from './money';

export interface Warehouse { code: string; nameAr: string; nameEn: string; threeCarUsd: string; fourCarUsd: string }
export interface Yard { state: string; stateName: string; name: string; warehouse: string; towUsd: string | null }
export interface WebsitePricing {
  listDate: string; // date of the owner's shipping price list (YYYY-MM-DD)
  serviceFeeUsd: string;
  transferFactor: string; // e.g. '1.020'
  extraPerCarUsd: string; // added to the ocean share and shown inside it
  warehouses: Warehouse[];
  yards: Yard[];
}

export type Load = 3 | 4;

export interface QuoteInput { auction: Auction; bidUsd: DecimalLike; yardIndex: number; load: Load; lydPerUsd: DecimalLike }

export interface Quote {
  feeLines: FeeLine[];
  feeSourceAr: string;
  bidUsd: string;
  feesUsd: string;
  towUsd: string | null;
  oceanUsd: string;
  transferUsd: string | null;
  serviceUsd: string;
  totalUsd: string | null;
  totalLyd: string | null;
  yard: Yard;
  warehouse: Warehouse;
  /** why no total can be given: the yard has no towing price yet, or the auction is IAAI (no IAAI yards in the list) */
  pending: null | 'YARD_PRICE' | 'IAAI_YARD';
}

export function calculateQuote(p: WebsitePricing, input: QuoteInput): Quote {
  const yard = p.yards[input.yardIndex];
  if (!yard) throw new Error('Unknown yard');
  const warehouse = p.warehouses.find((w) => w.code === yard.warehouse);
  if (!warehouse) throw new Error(`Unknown warehouse ${yard.warehouse}`);
  const bid = round2(dec(input.bidUsd).lt(0) ? 0 : input.bidUsd);
  const fees = auctionFees(input.auction, bid);
  const ocean = dec(input.load === 3 ? warehouse.threeCarUsd : warehouse.fourCarUsd).plus(p.extraPerCarUsd);
  const pending = input.auction === 'IAAI' ? 'IAAI_YARD' : yard.towUsd === null ? 'YARD_PRICE' : null;
  const service = dec(p.serviceFeeUsd);
  let transfer: string | null = null;
  let total: string | null = null;
  let totalLyd: string | null = null;
  if (!pending) {
    const base = bid.plus(fees.totalUsd).plus(yard.towUsd!).plus(ocean);
    const t = round2(base.times(dec(p.transferFactor).minus(1)));
    const tot = base.plus(t).plus(service);
    transfer = t.toFixed(2);
    total = tot.toFixed(2);
    totalLyd = round2(tot.times(dec(input.lydPerUsd))).toFixed(2);
  }
  return {
    feeLines: fees.lines, feeSourceAr: fees.sourceAr, bidUsd: bid.toFixed(2), feesUsd: fees.totalUsd,
    towUsd: yard.towUsd === null || input.auction === 'IAAI' ? null : dec(yard.towUsd).toFixed(2),
    oceanUsd: ocean.toFixed(2), transferUsd: transfer, serviceUsd: service.toFixed(2), totalUsd: total, totalLyd,
    yard, warehouse, pending,
  };
}

/** States present in the yard list, sorted by name, each with the indexes of its yards. */
export function statesOf(p: WebsitePricing): Array<{ code: string; name: string; yards: number[] }> {
  const m = new Map<string, { code: string; name: string; yards: number[] }>();
  p.yards.forEach((y, i) => {
    const e = m.get(y.state) ?? { code: y.state, name: y.stateName, yards: [] };
    e.yards.push(i);
    m.set(y.state, e);
  });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Validation of an edited price list; returns an Arabic error or null. */
export function pricingError(p: WebsitePricing): string | null {
  const money = (v: unknown) => typeof v === 'string' && /^\d{1,7}(\.\d{1,2})?$/.test(v);
  if (!money(p.serviceFeeUsd)) return 'خدمة زايدلي غير صالحة.';
  if (!money(p.extraPerCarUsd)) return 'الإضافة على كل سيارة غير صالحة.';
  if (typeof p.transferFactor !== 'string' || !/^\d(\.\d{1,4})?$/.test(p.transferFactor) || dec(p.transferFactor).lt(1) || dec(p.transferFactor).gt(1.5)) return 'معامل عمولة الحوالة يجب أن يكون بين 1 و 1.5 (مثال 1.020).';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.listDate)) return 'تاريخ قائمة الأسعار غير صالح.';
  if (!p.warehouses.length) return 'أضف مستودعاً واحداً على الأقل.';
  const codes = new Set<string>();
  for (const w of p.warehouses) {
    if (!/^[a-z0-9_-]{1,20}$/.test(w.code) || codes.has(w.code)) return `رمز المستودع «${w.code}» غير صالح أو مكرر.`;
    codes.add(w.code);
    if (!w.nameAr?.trim()) return 'اسم المستودع مطلوب.';
    if (!money(w.threeCarUsd) || !money(w.fourCarUsd)) return `أسعار الشحن للمستودع «${w.nameAr}» غير صالحة.`;
  }
  if (!p.yards.length) return 'أضف ساحة واحدة على الأقل.';
  const seen = new Set<string>();
  for (const y of p.yards) {
    if (!/^[A-Z]{2}$/.test(y.state) || !y.stateName?.trim() || !y.name?.trim()) return 'كل ساحة تحتاج ولاية (حرفين) واسماً.';
    if (!codes.has(y.warehouse)) return `الساحة «${y.name}» مربوطة بمستودع غير موجود.`;
    if (y.towUsd !== null && !money(y.towUsd)) return `سعر السحب للساحة «${y.name}» غير صالح.`;
    const k = `${y.state}|${y.name.trim().toLowerCase()}`;
    if (seen.has(k)) return `الساحة «${y.name}» مكررة في نفس الولاية.`;
    seen.add(k);
  }
  return null;
}
