'use client';
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DateInput } from '@/ui/components/date-input';
import { Button } from '@/ui/components/button';

/** Reusable date-range filter writing ?from=&to= into the URL. */
export function DateRangeFilter() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [from, setFrom] = useState<string | null>(sp.get('from'));
  const [to, setTo] = useState<string | null>(sp.get('to'));
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div><p className="text-xs">من</p><DateInput value={from} onChange={setFrom} /></div>
      <div><p className="text-xs">إلى</p><DateInput value={to} onChange={setTo} /></div>
      <Button onClick={() => { const p = new URLSearchParams(sp.toString()); if (from) p.set('from', from); else p.delete('from'); if (to) p.set('to', to); else p.delete('to'); router.push(`${pathname}?${p}`); }}>تطبيق</Button>
    </div>
  );
}
