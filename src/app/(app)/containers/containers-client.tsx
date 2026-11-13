'use client';
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, PageHeader } from '@/ui/components/card';
import { DataTable } from '@/ui/components/data-table';
import { Dialog } from '@/ui/components/dialog';
import { Input, Select } from '@/ui/components/input';
import { Money } from '@/ui/components/money-display';
import { ContainerForm } from '@/ui/forms/container-form';
import { useActor } from '@/ui/lib/actor-context';
import { formatDate } from '@/domain/dates';

interface Row { id: string; containerNo: string; bookingNo: string | null; shippingLine: { name: string } | null; portOfLoadingId: string | null; portOfArrivalId: string | null; etd: string | null; eta: string | null; statusId: string; amountUsd: string | null; carCount: number; daysUntilArrival: number | null; shareUsd: string | null }

export function ContainersClient({ data, statuses, ports }: { data: { rows: Row[]; total: number; page: number; pageSize: number }; statuses: Array<{ id: string; labelAr: string; code: string | null }>; ports: Record<string, string> }) {
  const actor = useActor();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(sp.get('q') ?? '');
  const st = Object.fromEntries(statuses.map((s) => [s.id, s]));
  const push = (k: string, v: string) => { const p = new URLSearchParams(sp.toString()); if (v) p.set(k, v); else p.delete(k); p.delete('page'); router.push(`${pathname}?${p}`); };
  return (
    <div>
      <PageHeader title="الحاويات والشحنات" actions={actor.can('CONTAINERS', 'create') && <Button onClick={() => setOpen(true)}>+ حاوية جديدة</Button>} />
      <div className="mb-3 flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="بحث برقم الحاوية أو الحجز" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && push('q', q)} />
        <Select className="max-w-xs" placeholder="كل الحالات" value={sp.get('statusId') ?? ''} onChange={(e) => push('statusId', e.target.value)} options={statuses.map((s) => ({ value: s.id, label: s.labelAr }))} />
      </div>
      <DataTable id="containers" rows={data.rows} rowKey={(r) => r.id} total={data.total} page={data.page} pageSize={data.pageSize} onRowClick={(r) => router.push(`/containers/${r.id}`)}
        columns={[
          { key: 'no', header: 'رقم الحاوية', sortKey: 'containerNo', cell: (r) => <span className="num font-bold">{r.containerNo}</span> },
          { key: 'booking', header: 'رقم الحجز', cell: (r) => <span className="num">{r.bookingNo ?? '—'}</span> },
          { key: 'line', header: 'خط الملاحة', cell: (r) => r.shippingLine?.name ?? '—' },
          { key: 'pol', header: 'ميناء التحميل', cell: (r) => (r.portOfLoadingId ? ports[r.portOfLoadingId] : '—') },
          { key: 'pod', header: 'ميناء الوصول', cell: (r) => (r.portOfArrivalId ? ports[r.portOfArrivalId] : '—') },
          { key: 'etd', header: 'ETD', sortKey: 'etd', cell: (r) => <span className="num">{formatDate(r.etd?.slice(0, 10))}</span> },
          { key: 'eta', header: 'ETA', sortKey: 'eta', cell: (r) => <span className="num">{formatDate(r.eta?.slice(0, 10))}</span> },
          { key: 'days', header: 'أيام حتى الوصول', cell: (r) => r.daysUntilArrival === null ? '—' : <Badge tone={r.daysUntilArrival < 0 ? 'gray' : r.daysUntilArrival <= 14 ? 'amber' : 'blue'}><span className="num">{r.daysUntilArrival}</span></Badge> },
          { key: 'status', header: 'الحالة', cell: (r) => <Badge>{st[r.statusId]?.labelAr}</Badge> },
          { key: 'count', header: 'عدد السيارات', sortKey: 'carCount', align: 'center', cell: (r) => <span className="num">{r.carCount}</span> },
          { key: 'cost', header: 'تكلفة الشحن $', align: 'end', cell: (r) => <Money value={r.amountUsd} currency="USD" /> },
          { key: 'share', header: 'حصة السيارة $', align: 'end', cell: (r) => <Money value={r.shareUsd} currency="USD" /> },
        ]} />
      <Dialog wide open={open} onOpenChange={setOpen} title="حاوية جديدة">
        <ContainerForm onSaved={(r) => { setOpen(false); const id = (r as { container: { id: string } }).container.id; router.push(`/containers/${id}`); }} />
      </Dialog>
    </div>
  );
}
