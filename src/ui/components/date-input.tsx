'use client';
import * as React from 'react';
import { Input } from './input';
import { toLatinDigits } from './money';

/** Date input displayed and typed as DD/MM/YYYY; value is ISO (YYYY-MM-DD). Native picker available via the calendar button. */
export function DateInput({ value, onChange, invalid, disabled, min, max }: {
  value: string | null; onChange: (iso: string | null) => void; invalid?: boolean; disabled?: boolean; min?: string; max?: string;
}) {
  const [text, setText] = React.useState(isoToDmy(value));
  const pickerRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => setText(isoToDmy(value)), [value]);
  return (
    <div className="relative">
      <Input dir="ltr" className="num pl-10 text-left" placeholder="DD/MM/YYYY" value={text} disabled={disabled} invalid={invalid}
        onChange={(e) => {
          const t = toLatinDigits(e.target.value).replace(/[^\d/]/g, '').slice(0, 10);
          setText(t);
          const iso = dmyToIso(t);
          if (iso) onChange(iso);
          else if (t === '') onChange(null);
        }}
        onBlur={() => setText(isoToDmy(value))} />
      <button type="button" disabled={disabled} aria-label="اختيار التاريخ" className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
        onClick={() => pickerRef.current?.showPicker?.()}>📅</button>
      <input ref={pickerRef} type="date" tabIndex={-1} className="pointer-events-none absolute left-0 top-0 h-0 w-0 opacity-0" value={value ?? ''} min={min} max={max}
        onChange={(e) => onChange(e.target.value || null)} />
    </div>
  );
}

export function isoToDmy(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
export function dmyToIso(t: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
