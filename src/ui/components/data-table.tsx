'use client';
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3 } from 'lucide-react';
import * as Popover from '@radix-ui/react-popover';
import { cn } from '../lib/cn';
import { Button } from './button';
import { Checkbox } from './input';
import { EmptyState } from './card';

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  sortKey?: string;
  align?: 'start' | 'end' | 'center';
  defaultHidden?: boolean;
  className?: string;
}

/**
 * Server-driven table: sort/page live in the URL (?sort=&dir=&page=) so lists stay fast with 10,000+ rows.
 * Sticky header, column chooser (remembered per table), keyboard focusable rows.
 */
export function DataTable<T>({ id, columns, rows, rowKey, total, page = 1, pageSize = 50, onRowClick, selectable, selected, onSelectedChange, empty }: {
  id: string; columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; total?: number; page?: number; pageSize?: number;
  onRowClick?: (r: T) => void; selectable?: boolean; selected?: Set<string>; onSelectedChange?: (s: Set<string>) => void; empty?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [hidden, setHidden] = React.useState<Set<string>>(() => new Set(columns.filter((c) => c.defaultHidden).map((c) => c.key)));
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(`cols:${id}`);
      if (raw) setHidden(new Set(JSON.parse(raw) as string[]));
    } catch { /* ignore */ }
  }, [id]);
  const toggleCol = (k: string) => {
    const n = new Set(hidden);
    if (n.has(k)) n.delete(k); else n.add(k);
    setHidden(n);
    try { localStorage.setItem(`cols:${id}`, JSON.stringify([...n])); } catch { /* ignore */ }
  };
  const visible = columns.filter((c) => !hidden.has(c.key));
  const sort = sp.get('sort');
  const dir = sp.get('dir') === 'asc' ? 'asc' : 'desc';
  const setParams = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) if (v === null) p.delete(k); else p.set(k, v);
    router.push(`${pathname}?${p.toString()}`);
  };
  const pages = total !== undefined ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  const allSelected = selectable && rows.length > 0 && rows.every((r) => selected?.has(rowKey(r)));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="num">{total !== undefined ? `${total.toLocaleString('en-US')} سجل` : ''}</span>
        <Popover.Root>
          <Popover.Trigger asChild>
            <Button variant="outline" size="sm"><Columns3 className="h-4 w-4" />الأعمدة</Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content dir="rtl" align="end" className="z-50 max-h-80 w-56 overflow-y-auto rounded-md border bg-background p-3 shadow-lg">
              <div className="flex flex-col gap-2">
                {columns.map((c) => <Checkbox key={c.key} checked={!hidden.has(c.key)} onChange={() => toggleCol(c.key)} label={c.header} />)}
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
      {rows.length === 0 ? (empty ?? <EmptyState title="لا توجد بيانات" description="لم يتم العثور على سجلات مطابقة." />) : (
        <div className="max-h-[70vh] overflow-auto rounded-md border">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                {selectable && (
                  <th className="w-8 p-2"><input type="checkbox" aria-label="تحديد الكل" checked={!!allSelected} onChange={(e) => {
                    const n = new Set(selected);
                    rows.forEach((r) => (e.target.checked ? n.add(rowKey(r)) : n.delete(rowKey(r))));
                    onSelectedChange?.(n);
                  }} /></th>
                )}
                {visible.map((c) => (
                  <th key={c.key} className={cn('whitespace-nowrap p-2 text-start font-semibold', c.align === 'end' && 'text-end', c.align === 'center' && 'text-center')}>
                    {c.sortKey ? (
                      <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => setParams({ sort: c.sortKey!, dir: sort === c.sortKey && dir === 'desc' ? 'asc' : 'desc', page: null })}>
                        {c.header}
                        {sort === c.sortKey && (dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                      </button>
                    ) : c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const k = rowKey(r);
                return (
                  <tr key={k} tabIndex={onRowClick ? 0 : undefined}
                    className={cn('border-t hover:bg-accent/60', onRowClick && 'cursor-pointer focus:bg-accent focus:outline-none')}
                    onClick={() => onRowClick?.(r)} onKeyDown={(e) => { if (e.key === 'Enter') onRowClick?.(r); }}>
                    {selectable && (
                      <td className="p-2" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label="تحديد" checked={!!selected?.has(k)} onChange={(e) => {
                          const n = new Set(selected);
                          if (e.target.checked) n.add(k); else n.delete(k);
                          onSelectedChange?.(n);
                        }} />
                      </td>
                    )}
                    {visible.map((c) => (
                      <td key={c.key} className={cn('whitespace-nowrap p-2', c.align === 'end' && 'text-end', c.align === 'center' && 'text-center', c.className)}>{c.cell(r)}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {total !== undefined && pages > 1 && (
        <div className="flex items-center justify-center gap-2 text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setParams({ page: String(page - 1) })}><ChevronRight className="h-4 w-4" />السابق</Button>
          <span className="num">{page} / {pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setParams({ page: String(page + 1) })}>التالي<ChevronLeft className="h-4 w-4" /></Button>
        </div>
      )}
    </div>
  );
}
