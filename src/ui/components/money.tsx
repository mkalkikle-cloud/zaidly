'use client';
import * as React from 'react';
import { Input, Select } from './input';
import { cn } from '../lib/cn';

export type Cur = 'USD' | 'LYD';
const CUR_OPTS = [{ value: 'USD', label: 'دولار $' }, { value: 'LYD', label: 'دينار د.ل' }];

/** Money input: Latin digits, max 2 decimals, thousands separators shown on blur. */
export function MoneyInput({ value, onChange, invalid, placeholder, disabled, className, id }: {
  value: string; onChange: (v: string) => void; invalid?: boolean; placeholder?: string; disabled?: boolean; className?: string; id?: string;
}) {
  const [focused, setFocused] = React.useState(false);
  const display = focused || !value ? value : formatThousands(value);
  return (
    <Input id={id} inputMode="decimal" dir="ltr" className={cn('num text-left', className)} value={display} disabled={disabled} invalid={invalid}
      placeholder={placeholder ?? '0.00'}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onChange={(e) => {
        const v = toLatinDigits(e.target.value).replace(/[^\d.]/g, '');
        const parts = v.split('.');
        const cleaned = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}` : v;
        onChange(cleaned);
      }} />
  );
}

export function RateInput({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <Input inputMode="decimal" dir="ltr" className="num text-left" value={value} disabled={disabled}
      onChange={(e) => onChange(toLatinDigits(e.target.value).replace(/[^\d.]/g, ''))} />
  );
}

export function CurrencySelect({ value, onChange, disabled }: { value: Cur; onChange: (c: Cur) => void; disabled?: boolean }) {
  return <Select options={CUR_OPTS} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Cur)} />;
}

/** Amount + currency + rate (rate editable only with permission). Shows the frozen equivalent. */
export function MoneyWithCurrency({ amount, currency, rate, onChange, canEditRate, invalid }: {
  amount: string; currency: Cur; rate: string; onChange: (p: { amount?: string; currency?: Cur; rate?: string }) => void; canEditRate: boolean; invalid?: boolean;
}) {
  const a = Number(amount || 0);
  const r = Number(rate || 0);
  const eq = r > 0 ? (currency === 'USD' ? a * r : a / r) : 0; // display only — server recalculates with decimals
  return (
    <div className="grid grid-cols-[1fr_8rem_7rem] gap-2">
      <MoneyInput value={amount} onChange={(v) => onChange({ amount: v })} invalid={invalid} />
      <CurrencySelect value={currency} onChange={(c) => onChange({ currency: c })} />
      <div title="سعر الصرف (دينار لكل دولار)"><RateInput value={rate} disabled={!canEditRate} onChange={(v) => onChange({ rate: v })} /></div>
      {a > 0 && r > 0 && (
        <p className="num col-span-3 text-xs text-muted-foreground">
          ≈ {formatThousands(eq.toFixed(2))} {currency === 'USD' ? 'د.ل' : '$'} بسعر {rate}
        </p>
      )}
    </div>
  );
}

export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, '');
}

export function formatThousands(v: string): string {
  const [i, f] = v.split('.');
  return `${(i ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${f !== undefined ? '.' + f : ''}`;
}
