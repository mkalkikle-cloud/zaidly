import { formatMoney, formatNumber, type Currency } from '@/domain/money';
import { cn } from '../lib/cn';

export function Money({ value, currency, className, approx }: { value: string | number | null | undefined; currency: Currency; className?: string; approx?: boolean }) {
  if (value === null || value === undefined || value === '') return <span className="text-muted-foreground">—</span>;
  const neg = Number(value) < 0;
  return <span className={cn('num', neg && 'text-red-700', className)}>{approx ? '≈ ' : ''}{formatMoney(String(value), currency)}</span>;
}
export function Num({ value, dp = 2 }: { value: string | number | null | undefined; dp?: number }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">—</span>;
  return <span className="num">{formatNumber(String(value), dp)}</span>;
}
export function Hidden() {
  return <span className="text-xs text-muted-foreground" title="ليست لديك صلاحية رؤية هذه القيمة">مخفي</span>;
}
