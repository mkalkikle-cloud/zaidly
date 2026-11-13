/**
 * Business dates are calendar dates without time ("YYYY-MM-DD", type IsoDate).
 * "Today" is always computed in Africa/Tripoli. DB DATE columns are mapped via UTC midnight.
 */
export type IsoDate = string;
export const TZ = 'Africa/Tripoli';
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: string): boolean {
  if (!ISO_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Calendar date in a time zone for an instant (default now). */
export function dateInTz(instant: Date = new Date(), tz: string = TZ): IsoDate {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function todayTripoli(now: Date = new Date()): IsoDate {
  return dateInTz(now, TZ);
}

export function toDbDate(d: IsoDate): Date {
  if (!isIsoDate(d)) throw new Error(`Invalid date: ${d}`);
  return new Date(`${d}T00:00:00.000Z`);
}

export function fromDbDate(d: Date | null | undefined): IsoDate | null {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

export function addDays(d: IsoDate, n: number): IsoDate {
  const x = toDbDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

/** b − a in whole days. */
export function diffDays(a: IsoDate, b: IsoDate): number {
  return Math.round((toDbDate(b).getTime() - toDbDate(a).getTime()) / 86400000);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(d: IsoDate): number {
  return toDbDate(d).getUTCDay();
}

/**
 * Excel WORKDAY(start, n) for US business days: Mon–Fri, skipping optional holidays (D-18).
 * n ≥ 0. n = 0 returns start unchanged (Excel semantics).
 */
export function addUsBusinessDays(start: IsoDate, n: number, holidays: ReadonlySet<IsoDate> = new Set()): IsoDate {
  if (!Number.isInteger(n) || n < 0) throw new Error('Business days must be a non-negative integer');
  let d = start;
  let counted = 0;
  while (counted < n) {
    d = addDays(d, 1);
    const wd = weekday(d);
    if (wd !== 0 && wd !== 6 && !holidays.has(d)) counted++;
  }
  return d;
}

/** DD/MM/YYYY */
export function formatDate(d: IsoDate | Date | null | undefined): string {
  if (!d) return '—';
  const iso = typeof d === 'string' ? d : fromDbDate(d)!;
  const [y, m, day] = iso.split('-');
  return `${day}/${m}/${y}`;
}

/** DD/MM/YYYY HH:mm in Tripoli */
export function formatDateTime(d: Date | null | undefined): string {
  if (!d) return '—';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${g('day')}/${g('month')}/${g('year')} ${g('hour')}:${g('minute')}`;
}

/** Parse DD/MM/YYYY or YYYY-MM-DD into IsoDate (null if invalid). */
export function parseUserDate(s: string): IsoDate | null {
  const t = s.trim();
  if (isIsoDate(t)) return t;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : null;
}

export function yearOf(d: IsoDate): number {
  return Number(d.slice(0, 4));
}
export function monthOf(d: IsoDate): number {
  return Number(d.slice(5, 7));
}
