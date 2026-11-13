'use client';
import { useEffect, useRef, useState } from 'react';
import { Input } from './input';
import { api } from '../lib/api-client';
import { cn } from '../lib/cn';

export interface SearchOption { id: string; label: string; sub?: string }

/** Async searchable select (customers, containers, orders). */
export function SearchSelect({ url, value, valueLabel, onChange, placeholder, invalid, disabled, clearable = true }: {
  url: (q: string) => string; value: string | null; valueLabel?: string | null; onChange: (id: string | null, opt?: SearchOption) => void;
  placeholder?: string; invalid?: boolean; disabled?: boolean; clearable?: boolean;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SearchOption[]>([]);
  const [label, setLabel] = useState(valueLabel ?? '');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setLabel(valueLabel ?? ''), [valueLabel]);
  useEffect(() => {
    if (!open) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api<SearchOption[]>('GET', url(q)).then(setItems).catch(() => setItems([]));
    }, 250);
    return () => clearTimeout(timer.current);
  }, [q, open, url]);
  return (
    <div className="relative">
      <Input value={open ? q : label} placeholder={placeholder ?? 'ابحث…'} invalid={invalid} disabled={disabled}
        onFocus={() => { setOpen(true); setQ(''); }} onBlur={() => setTimeout(() => setOpen(false), 200)} onChange={(e) => setQ(e.target.value)} />
      {value && clearable && !disabled && <button type="button" className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground" onClick={() => { onChange(null); setLabel(''); }}>✕</button>}
      {open && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-background shadow-lg">
          {items.length === 0 && <p className="p-3 text-center text-xs text-muted-foreground">لا نتائج</p>}
          {items.map((i) => (
            <button type="button" key={i.id} className={cn('block w-full px-3 py-2 text-start text-sm hover:bg-accent', i.id === value && 'bg-accent')}
              onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(i.id, i); setLabel(i.label); setOpen(false); }}>
              <span className="font-semibold">{i.label}</span>{i.sub && <span className="num mr-2 text-xs text-muted-foreground">{i.sub}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
