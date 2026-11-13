import Decimal from 'decimal.js';

/**
 * Money primitives. All monetary math in the system goes through Decimal —
 * never through JS floating point numbers.
 */
export const Dec = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_UP });
export type Dec = Decimal;

export const CURRENCIES = ['USD', 'LYD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export type DecimalLike = Decimal | string | number | { toString(): string } | null | undefined;

/** Parse any decimal-ish value. null/undefined/'' → 0. Throws on garbage. */
export function dec(v: DecimalLike): Decimal {
  if (v === null || v === undefined) return new Dec(0);
  if (v instanceof Decimal) return new Dec(v);
  const s = typeof v === 'string' ? v.trim().replace(/,/g, '') : v.toString();
  if (s === '') return new Dec(0);
  const d = new Dec(s);
  if (!d.isFinite()) throw new Error(`Invalid decimal: ${s}`);
  return d;
}

/** Round half-up to 2 decimals (the posting precision, decision D-06). */
export function round2(v: DecimalLike): Decimal {
  return dec(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function sum(values: DecimalLike[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(dec(v)), new Dec(0));
}

export function isZero(v: DecimalLike): boolean {
  return dec(v).isZero();
}

/** Canonical string for DB writes (Prisma accepts strings for Decimal columns). */
export function toDb(v: DecimalLike, dp = 4): string {
  return dec(v).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP).toFixed(dp);
}

export interface Converted {
  amount: Decimal;
  currency: Currency;
  rate: Decimal; // LYD per 1 USD
  amountUsd: Decimal;
  amountLyd: Decimal;
}

/**
 * Freeze a transaction amount in both currencies at a given rate (LYD per USD).
 * The entered side is kept exactly; the other side is rounded to 0.01.
 */
export function convert(amount: DecimalLike, currency: Currency, rate: DecimalLike): Converted {
  const a = round2(amount);
  const r = dec(rate);
  if (r.lte(0)) throw new Error('Exchange rate must be positive');
  if (currency === 'USD') return { amount: a, currency, rate: r, amountUsd: a, amountLyd: round2(a.times(r)) };
  return { amount: a, currency, rate: r, amountUsd: round2(a.div(r)), amountLyd: a };
}

/** Amount of a converted value expressed in a target currency (uses the frozen side). */
export function inCurrency(c: { amountUsd: DecimalLike; amountLyd: DecimalLike }, target: Currency): Decimal {
  return target === 'USD' ? dec(c.amountUsd) : dec(c.amountLyd);
}

/** Convert an amount between currencies at a rate (no freezing). */
export function exchange(amount: DecimalLike, from: Currency, to: Currency, rate: DecimalLike): Decimal {
  if (from === to) return round2(amount);
  return from === 'USD' ? round2(dec(amount).times(dec(rate))) : round2(dec(amount).div(dec(rate)));
}

export const CURRENCY_SYMBOL: Record<Currency, string> = { USD: '$', LYD: 'د.ل' };
export const CURRENCY_NAME_AR: Record<Currency, string> = { USD: 'دولار', LYD: 'دينار' };

/** 1234.5 → "1,234.50" (always Latin digits, 2 dp). */
export function formatNumber(v: DecimalLike, dp = 2): string {
  const d = dec(v).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
  const neg = d.isNeg();
  const [i, f] = d.abs().toFixed(dp).split('.');
  const grouped = (i ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${grouped}${dp > 0 ? '.' + f : ''}`;
}

export function formatMoney(v: DecimalLike, currency: Currency): string {
  return currency === 'USD' ? `$ ${formatNumber(v)}` : `${formatNumber(v)} د.ل`;
}

export function formatPercent(v: DecimalLike, dp = 2): string {
  return `${formatNumber(dec(v).times(100), dp)}%`;
}
