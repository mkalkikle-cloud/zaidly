/**
 * Pure implementation of every Excel formula (sheet «السيارات» N…AD and «الشحنات» I, J, L).
 * No I/O here — the services feed these functions and persist the results.
 */
import { dec, round2, sum, type Dec, type DecimalLike, type Currency } from './money';
import { addUsBusinessDays, diffDays, type IsoDate } from './dates';

export interface OrderCalcInput {
  k: DecimalLike; // BID
  l: DecimalLike; // AUCTION_FEE
  m: DecimalLike; // US_TOWING
  p: DecimalLike; // ocean share (from container allocation), 0 when no container
  customsMode: 'ESTIMATE' | 'ACTUAL';
  customsRate: DecimalLike; // snapshot, e.g. 0.20
  customsActualUsd: DecimalLike; // Σ CUSTOMS_ACTUAL entries (USD)
  s: DecimalLike;
  t: DecimalLike;
  u: DecimalLike;
  companyFinesUsd: DecimalLike;
  dealCurrency: Currency;
  salePrice: DecimalLike; // W in deal currency
  approvedDiscounts: DecimalLike; // in deal currency
  saleRate: DecimalLike; // LYD per USD used to express a LYD sale in USD
  customerFines: DecimalLike; // in deal currency (pending + paid)
  paid: DecimalLike; // AB in deal currency
  purchaseDate: IsoDate;
  deadlineDays: number;
  holidays?: ReadonlySet<IsoDate>;
}

export interface OrderCalcResult {
  n: Dec; q: Dec; r: Dec; v: Dec;
  wNet: Dec; wNetUsd: Dec;
  x: Dec | null; y: Dec | null;
  ab: Dec; ac: Dec;
  ad: IsoDate;
}

export function computeOrder(i: OrderCalcInput): OrderCalcResult {
  const n = round2(sum([i.k, i.l, i.m])); // N = K + L + M
  const q = round2(n.plus(dec(i.p))); // Q = N + P
  const r = i.customsMode === 'ACTUAL' ? round2(i.customsActualUsd) : round2(q.times(dec(i.customsRate))); // R = Q × rate (or actual)
  const v = round2(sum([q, r, i.s, i.t, i.u, i.companyFinesUsd])); // V = Q + R + S + T + U (+ company fines)
  const w = dec(i.salePrice);
  const wNet = round2(w.minus(dec(i.approvedDiscounts)));
  const wNetUsd = i.dealCurrency === 'USD' ? wNet : round2(wNet.div(dec(i.saleRate)));
  // X = W(net) − V only when a sale price exists; Y = X ÷ W(net)
  const x = w.gt(0) ? round2(wNetUsd.minus(v)) : null;
  const y = w.gt(0) && wNetUsd.gt(0) && x ? x.div(wNetUsd).toDecimalPlaces(6) : w.gt(0) ? dec(0) : null;
  const ab = round2(i.paid);
  const ac = round2(wNet.plus(dec(i.customerFines)).minus(ab)); // AC = W(net) + customer fines − AB
  const ad = addUsBusinessDays(i.purchaseDate, i.deadlineDays, i.holidays); // AD = WORKDAY(B, days)
  return { n, q, r, v, wNet, wNetUsd, x, y, ab, ac, ad };
}

// ─────────────── container (sheet «الشحنات») ───────────────

export interface AllocationCar {
  orderId: string;
  orderNo: string;
  basis: DecimalLike; // car N for BY_VALUE
  manual?: DecimalLike | null;
}

/**
 * Split a container total across its cars so that Σ shares = total EXACTLY.
 * EQUAL: total ÷ n rounded to cents, remainder on the last car (ordered by order number).
 * BY_VALUE: proportional to N; falls back to EQUAL when ΣN = 0. MANUAL: must already sum to total.
 */
export function allocate(total: DecimalLike, cars: AllocationCar[], method: 'EQUAL' | 'BY_VALUE' | 'MANUAL'): Map<string, Dec> {
  const T = round2(total);
  const out = new Map<string, Dec>();
  if (cars.length === 0) return out;
  const sorted = [...cars].sort((a, b) => a.orderNo.localeCompare(b.orderNo));
  if (method === 'MANUAL') {
    const s = round2(sum(sorted.map((c) => c.manual ?? 0)));
    if (!s.eq(T)) throw new Error(`MANUAL_ALLOCATION_MISMATCH:${s.toFixed(2)}:${T.toFixed(2)}`);
    for (const c of sorted) out.set(c.orderId, round2(c.manual ?? 0));
    return out;
  }
  const totalBasis = sum(sorted.map((c) => c.basis));
  const useValue = method === 'BY_VALUE' && totalBasis.gt(0);
  let acc = dec(0);
  sorted.forEach((c, idx) => {
    let share: Dec;
    if (idx === sorted.length - 1) share = T.minus(acc);
    else share = useValue ? round2(T.times(dec(c.basis)).div(totalBasis)) : round2(T.div(sorted.length));
    acc = acc.plus(share);
    out.set(c.orderId, share);
  });
  return out;
}

/** Container L: ETA − today (calendar days, Tripoli). */
export function daysUntilArrival(eta: IsoDate | null, today: IsoDate): number | null {
  return eta ? diffDays(today, eta) : null;
}

// ─────────────── identifiers ───────────────

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

export function normalizeVin(v: string): string {
  return v.trim().toUpperCase().replace(/[\s-]/g, '');
}

export interface VinCheck { ok: boolean; error?: string; warning?: string }

export function checkVin(raw: string): VinCheck {
  const v = normalizeVin(raw);
  if (v.length !== 17) return { ok: false, error: 'رقم الشاصي (VIN) يجب أن يكون 17 خانة.' };
  if (/[IOQ]/.test(v)) return { ok: false, error: 'رقم الشاصي لا يحتوي الأحرف I أو O أو Q.' };
  if (!VIN_RE.test(v)) return { ok: false, error: 'رقم الشاصي يحتوي رموزاً غير مسموحة.' };
  if (/^[1-5]/.test(v)) {
    let s = 0;
    for (let i = 0; i < 17; i++) {
      const ch = v[i]!;
      const val = /\d/.test(ch) ? Number(ch) : TRANSLIT[ch]!;
      s += val * WEIGHTS[i]!;
    }
    const r = s % 11;
    const expected = r === 10 ? 'X' : String(r);
    if (v[8] !== expected) return { ok: true, warning: `تنبيه: خانة التحقق في رقم الشاصي لا تطابق (المتوقع ${expected}). تأكد من الرقم.` };
  }
  return { ok: true };
}

/** ISO 6346 container number: 3-letter owner + category U/J/Z + 6 digits + check digit. */
export function checkContainerNo(raw: string): VinCheck {
  const c = raw.trim().toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]{3}[UJZ]\d{7}$/.test(c)) return { ok: false, error: 'رقم الحاوية غير صحيح (مثال: MSKU1234567).' };
  const val = (ch: string) => {
    if (/\d/.test(ch)) return Number(ch);
    let n = ch.charCodeAt(0) - 55; // A=10
    n += Math.floor((n - 1) / 10); // skip multiples of 11
    return n;
  };
  let s = 0;
  for (let i = 0; i < 10; i++) s += val(c[i]!) * 2 ** i;
  const check = (s % 11) % 10;
  if (Number(c[10]) !== check) return { ok: true, warning: `تنبيه: خانة التحقق لرقم الحاوية لا تطابق معيار ISO 6346 (المتوقع ${check}). تأكد من الرقم.` };
  return { ok: true };
}

export function normalizeContainerNo(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]/g, '');
}
