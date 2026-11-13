/**
 * Amount in Arabic words (تفقيط) for receipts — supports USD (دولار/سنت) and LYD (دينار/درهم, 1 LYD = 1000 dirham;
 * amounts are stored at 2 dp so the fraction is expressed in dirhams ×10).
 */
import { dec, type DecimalLike, type Currency } from './money';

const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(HUNDREDS[h]!);
  if (r) {
    if (r < 20) parts.push(ONES[r]!);
    else {
      const o = r % 10;
      const t = Math.floor(r / 10);
      parts.push(o ? `${ONES[o]} و${TENS[t]}` : TENS[t]!);
    }
  }
  return parts.join(' و');
}

interface Scale { one: string; two: string; plural: string; single: string }
const SCALES: Scale[] = [
  { one: '', two: '', plural: '', single: '' },
  { one: 'ألف', two: 'ألفان', plural: 'آلاف', single: 'ألفاً' },
  { one: 'مليون', two: 'مليونان', plural: 'ملايين', single: 'مليوناً' },
  { one: 'مليار', two: 'ملياران', plural: 'مليارات', single: 'ملياراً' },
];

export function integerToArabicWords(n: number, beforeNoun = false): string {
  if (!Number.isFinite(n) || n < 0) throw new Error('invalid');
  if (n === 0) return 'صفر';
  const groups: number[] = [];
  let x = Math.floor(n);
  while (x > 0) {
    groups.push(x % 1000);
    x = Math.floor(x / 1000);
  }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]!;
    if (!g) continue;
    if (i === 0) {
      parts.push(below1000(g));
      continue;
    }
    const s = SCALES[i]!;
    const lastGroup = groups.slice(0, i).every((x) => x === 0);
    if (g === 1) parts.push(s.one);
    else if (g === 2) parts.push(s.two);
    else if (g >= 3 && g <= 10) parts.push(`${below1000(g)} ${s.plural}`);
    else parts.push(`${below1000(g)} ${beforeNoun && lastGroup ? s.one : s.single}`);
  }
  return parts.join(' و');
}

type Forms = [string, string, string, string, string];
const UNITS: Record<Currency, { major: Forms; minor: Forms; minorFactor: number }> = {
  // [one, two, 3–10 (plural), 11–99 (accusative), round hundreds/thousands (genitive singular)]
  USD: { major: ['دولار واحد', 'دولاران', 'دولارات', 'دولاراً', 'دولار'], minor: ['سنت واحد', 'سنتان', 'سنتات', 'سنتاً', 'سنت'], minorFactor: 100 },
  LYD: { major: ['دينار ليبي واحد', 'ديناران ليبيان', 'دنانير ليبية', 'ديناراً ليبياً', 'دينار ليبي'], minor: ['درهم واحد', 'درهمان', 'دراهم', 'درهماً', 'درهم'], minorFactor: 1000 },
};

function withUnit(n: number, u: Forms): string {
  if (n === 1) return u[0];
  if (n === 2) return u[1];
  const mod = n % 100;
  const word = integerToArabicWords(n, true);
  if (mod === 0) return `${word} ${u[4]}`;
  if (mod === 1 || mod === 2) return `${word} ${u[4]}`;
  return mod >= 3 && mod <= 10 ? `${word} ${u[2]}` : `${word} ${u[3]}`;
}

/** e.g. 5000 USD → "فقط خمسة آلاف دولار لا غير" */
export function amountInArabicWords(amount: DecimalLike, currency: Currency): string {
  const a = dec(amount).abs().toDecimalPlaces(2);
  const major = a.floor().toNumber();
  const minor = a.minus(a.floor()).times(UNITS[currency].minorFactor).toDecimalPlaces(0).toNumber();
  const u = UNITS[currency];
  const parts: string[] = [];
  if (major > 0) parts.push(withUnit(major, u.major));
  if (minor > 0) parts.push(withUnit(minor, u.minor));
  if (!parts.length) parts.push(`صفر ${currency === 'USD' ? 'دولار' : 'دينار'}`);
  return `فقط ${parts.join(' و')} لا غير`;
}
