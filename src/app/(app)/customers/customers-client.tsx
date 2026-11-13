'use client';
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, PageHeader } from '@/ui/components/card';
import { DataTable } from '@/ui/components/data-table';
import { Dialog } from '@/ui/components/dialog';
import { Input } from '@/ui/components/input';
import { Money } from '@/ui/components/money-display';
import { CustomerForm } from '@/ui/forms/customer-form';
import { useActor } from '@/ui/lib/actor-context';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export function CustomersClient({ data }: { data: { rows: R[]; total: number; page: number; pageSize: number } }) {
  const actor = useActor();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader title="العملاء" actions={<>
        {actor.can('CUSTOMERS', 'export') && <Button variant="outline" asChild><a href={`/api/export/customers?format=xlsx&q=${encodeURIComponent(q)}`}>Excel</a></Button>}
        {actor.can('CUSTOMERS', 'create') && <Button onClick={() => setOpen(true)}>+ عميل جديد</Button>}
      </>} />
      <div className="mb-3 flex gap-2"><Input className="max-w-sm" placeholder="بحث بالاسم أو الهاتف أو الرمز" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && router.push(`${pathname}?q=${encodeURIComponent(q)}`)} /></div>
      <DataTable id="customers" rows={data.rows} rowKey={(r) => r.id} total={data.total} page={data.page} pageSize={data.pageSize} onRowClick={(r) => router.push(`/customers/${r.id}`)}
        columns={[
          { key: 'code', header: 'الرمز', sortKey: 'customerCode', cell: (r) => <span className="num">{r.customerCode}</span> },
          { key: 'name', header: 'الاسم', sortKey: 'name', cell: (r) => <>{r.name} {r.isBlocked && <Badge tone="red">محظور</Badge>}</> },
          { key: 'phone', header: 'الهاتف', cell: (r) => <span className="num">{r.phone1 ?? '—'}</span> },
          { key: 'cars', header: 'عدد السيارات', align: 'center', cell: (r) => <span className="num">{r.cars}</span> },
          ...(actor.field('balance.view') ? [
            { key: 'sales', header: 'إجمالي المبيعات $', align: 'end' as const, cell: (r: R) => <Money value={r.salesUsd} currency="USD" /> },
            { key: 'paid', header: 'إجمالي المدفوع $', align: 'end' as const, cell: (r: R) => <Money value={r.paidUsd} currency="USD" /> },
            { key: 'rem', header: 'المتبقي $', align: 'end' as const, cell: (r: R) => <Money value={r.remainingUsd} currency="USD" className={Number(r.remainingUsd) > 0 ? 'font-bold text-red-700' : ''} /> },
          ] : []),
        ]} />
      <Dialog wide open={open} onOpenChange={setOpen} title="عميل جديد"><CustomerForm onSaved={(r) => { setOpen(false); router.push(`/customers/${r.customer.id}`); }} /></Dialog>
    </div>
  );
}
