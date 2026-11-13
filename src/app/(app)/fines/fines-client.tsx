'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader } from '@/ui/components/card';
import { DataTable } from '@/ui/components/data-table';
import { Dialog } from '@/ui/components/dialog';
import { Field, Select } from '@/ui/components/input';
import { SearchSelect } from '@/ui/components/search-select';
import { Money } from '@/ui/components/money-display';
import { FineForm } from '@/ui/forms/fine-form';
import { FINE_STATUS } from '@/ui/order/fines-section';
import { useActor } from '@/ui/lib/actor-context';
import { useLookups } from '@/ui/lib/lookups';
import { formatDate } from '@/domain/dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export function FinesClient({ rows, risk, status }: { rows: R[]; risk: R[]; status: string }) {
  const actor = useActor();
  const router = useRouter();
  const lk = useLookups();
  const [containerFine, setContainerFine] = useState(false);
  const [cid, setCid] = useState<string | null>(null);
  const types = Object.fromEntries((lk?.fineTypes ?? []).map((t) => [t.id, t.labelAr]));
  return (
    <div className="space-y-4">
      <PageHeader title="الغرامات" actions={<>
        {actor.can('FINES', 'export') && <Button variant="outline" asChild><a href="/api/export/fines?format=xlsx">Excel</a></Button>}
        {actor.can('FINES', 'create') && actor.field('cost.view') && <Button onClick={() => setContainerFine(true)}>+ غرامة على حاوية</Button>}
      </>} />
      {risk.length > 0 && (
        <Card className="border-red-300">
          <CardHeader><CardTitle className="text-red-700">سيارات معرضة لغرامة تأخير المزاد ({risk.length})</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">{risk.map((o) => <Link key={o.id} href={`/orders/${o.id}`}><Badge tone="red"><span className="num">{o.orderNo} — {formatDate(o.adAuctionDeadline.slice(0, 10))}</span></Badge></Link>)}</CardContent>
        </Card>
      )}
      <Select className="max-w-xs" placeholder="كل الحالات" value={status} onChange={(e) => router.push(`/fines${e.target.value ? `?status=${e.target.value}` : ''}`)} options={Object.entries(FINE_STATUS).map(([v, [, l]]) => ({ value: v, label: l }))} />
      <DataTable id="fines" rows={rows} rowKey={(r) => r.id} columns={[
        { key: 'date', header: 'التاريخ', cell: (r) => <span className="num">{formatDate(r.businessDate.slice(0, 10))}</span> },
        { key: 'type', header: 'النوع', cell: (r) => types[r.fineTypeId] ?? '' },
        { key: 'ref', header: 'السيارة / الحاوية', cell: (r) => r.order ? <Link className="num text-primary" href={`/orders/${r.order.id}`}>{r.order.orderNo}</Link> : <Link className="num text-primary" href={`/containers/${r.container.id}`}>{r.container.containerNo}</Link> },
        { key: 'cust', header: 'العميل', cell: (r) => r.order?.customer?.name ?? '—' },
        { key: 'to', header: 'على', cell: (r) => r.chargedTo === 'COMPANY' ? 'الشركة' : 'العميل' },
        { key: 'amt', header: 'المبلغ', align: 'end', cell: (r) => <Money value={r.amount} currency={r.currency} /> },
        { key: 'st', header: 'الحالة', cell: (r) => <Badge tone={FINE_STATUS[r.status]![0]}>{FINE_STATUS[r.status]![1]}</Badge> },
      ]} />
      <Dialog wide open={containerFine} onOpenChange={setContainerFine} title="غرامة على حاوية (تُوزع على سياراتها بالتساوي)">
        <Field label="الحاوية"><SearchSelect url={(q) => `/api/search/containers?q=${encodeURIComponent(q)}`} value={cid} onChange={setCid} /></Field>
        {cid && <div className="mt-3"><FineForm containerId={cid} hasCustomer={false} onSaved={() => { setContainerFine(false); router.refresh(); }} /></div>}
      </Dialog>
    </div>
  );
}
