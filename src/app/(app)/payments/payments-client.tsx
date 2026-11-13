'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, PageHeader } from '@/ui/components/card';
import { DataTable } from '@/ui/components/data-table';
import { Dialog } from '@/ui/components/dialog';
import { Input } from '@/ui/components/input';
import { Money } from '@/ui/components/money-display';
import { PaymentForm } from '@/ui/forms/payment-form';
import { useActor } from '@/ui/lib/actor-context';
import { formatDate } from '@/domain/dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export function PaymentsClient({ data }: { data: { rows: R[]; total: number; page: number; pageSize: number } }) {
  const actor = useActor();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader title="المدفوعات" description="دفعات العملاء بالدينار والدولار مع سعر الصرف المُجمَّد لكل دفعة."
        actions={<>
          {actor.can('PAYMENTS', 'export') && <Button variant="outline" asChild><a href="/api/export/payments?format=xlsx">Excel</a></Button>}
          {actor.can('PAYMENTS', 'create') && <Button onClick={() => setOpen(true)}>+ دفعة</Button>}
        </>} />
      <div className="mb-3"><Input className="max-w-sm" placeholder="بحث برقم الإيصال أو اسم العميل" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && router.push(`${pathname}?q=${encodeURIComponent(q)}`)} /></div>
      <DataTable id="payments" rows={data.rows} rowKey={(r) => r.id} total={data.total} page={data.page} pageSize={data.pageSize}
        columns={[
          { key: 'no', header: 'الإيصال', cell: (r) => <span className="num font-bold">{r.receiptNo}</span> },
          { key: 'date', header: 'التاريخ', cell: (r) => <span className="num">{formatDate(r.businessDate.slice(0, 10))}</span> },
          { key: 'cust', header: 'العميل', cell: (r) => <Link className="text-primary" href={`/customers/${r.customer.id}`}>{r.customer.name}</Link> },
          { key: 'orders', header: 'السيارة', cell: (r) => r.allocations.length ? r.allocations.map((a: R) => <Link key={a.id} className="num ml-1 text-primary" href={`/orders/${a.order.id}`}>{a.order.orderNo}</Link>) : <Badge tone="amber">غير مخصصة</Badge> },
          { key: 'kind', header: 'النوع', cell: (r) => r.kind === 'REFUND' ? <Badge tone="red">ردّ</Badge> : <Badge tone="green">قبض</Badge> },
          { key: 'amt', header: 'المبلغ', align: 'end', cell: (r) => <Money value={r.amount} currency={r.currency} /> },
          { key: 'rate', header: 'السعر', align: 'end', cell: (r) => <span className="num">{r.exchangeRate}</span> },
          { key: 'usd', header: 'بالدولار', align: 'end', cell: (r) => <Money value={r.amountUsd} currency="USD" /> },
          { key: 'print', header: '', cell: (r) => <a className="text-xs text-primary underline" target="_blank" rel="noreferrer" href={`/api/documents/receipt/${r.id}`}>طباعة</a> },
        ]} />
      <Dialog wide open={open} onOpenChange={setOpen} title="دفعة جديدة">
        <PaymentForm draftKey="pay-new" onSaved={(p) => { setOpen(false); router.refresh(); window.open(`/api/documents/receipt/${p.id}`, '_blank'); }} />
      </Dialog>
    </div>
  );
}
