'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Filter } from 'lucide-react';
import { Button } from '@/ui/components/button';
import { Badge, PageHeader } from '@/ui/components/card';
import { DataTable, type Column } from '@/ui/components/data-table';
import { Dialog } from '@/ui/components/dialog';
import { Checkbox, Field, Input, Select } from '@/ui/components/input';
import { DateInput } from '@/ui/components/date-input';
import { SearchSelect } from '@/ui/components/search-select';
import { Money } from '@/ui/components/money-display';
import { StatusChanger } from '@/ui/forms/status-changer';
import { useActor } from '@/ui/lib/actor-context';
import { useLookups, opts } from '@/ui/lib/lookups';
import { useSubmit } from '@/ui/lib/hooks';
import { CATEGORY_TABS } from '@/domain/seed-data';
import { formatDate, todayTripoli } from '@/domain/dates';
import { cn } from '@/ui/lib/cn';
import type { OrderView } from '@/ui/order/types';

export function OrdersClient({ data, counts }: { data: { rows: OrderView[]; total: number; page: number; pageSize: number }; counts: Record<string, number> }) {
  const actor = useActor();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const lk = useLookups();
  const tab = sp.get('tab') ?? 'ALL';
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState(false);
  const [assign, setAssign] = useState(false);
  const [container, setContainer] = useState<string | null>(null);
  const [status, setStatus] = useState(false);
  const { submit, pending } = useSubmit();
  const push = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v); else p.delete(k);
    if (!('page' in patch)) p.delete('page');
    router.push(`${pathname}?${p}`);
  };
  const today = todayTripoli();
  const cols: Column<OrderView>[] = [
    { key: 'no', header: 'الطلبية', sortKey: 'orderNo', cell: (r) => <Link href={`/orders/${r.id}`} className="num font-bold text-primary" onClick={(e) => e.stopPropagation()}>{r.orderNo}</Link> },
    { key: 'date', header: 'تاريخ الشراء', sortKey: 'purchaseDate', cell: (r) => <span className="num">{formatDate(r.purchaseDate.slice(0, 10))}</span> },
    { key: 'car', header: 'السيارة', cell: (r) => `${r.modelText ?? ''} ${r.modelYear}` },
    { key: 'vin', header: 'VIN', sortKey: 'vin', cell: (r) => <span className="num text-xs">{r.vin}</span> },
    { key: 'lot', header: 'اللوت', cell: (r) => <span className="num">{r.lotNo}</span> },
    { key: 'container', header: 'الحاوية', cell: (r) => r.container ? <span className="num">{r.container.containerNo}</span> : '—' },
    { key: 'customer', header: 'العميل', cell: (r) => r.customer?.name ?? <Badge tone="gray">مخزون</Badge> },
    { key: 'status', header: 'الحالة', cell: (r) => <Badge tone="blue">{r.status.nameAr}</Badge> },
    { key: 'ad', header: 'موعد دفع المزاد', sortKey: 'adAuctionDeadline', defaultHidden: true, cell: (r) => <span className={cn('num', r.status.systemKey === 'AWAITING_AUCTION_PAYMENT' && r.adAuctionDeadline.slice(0, 10) < today && 'font-bold text-red-700')}>{formatDate(r.adAuctionDeadline.slice(0, 10))}</span> },
    ...(actor.field('cost.view') ? [{ key: 'v', header: 'التكلفة V $', sortKey: 'vTotalCost', align: 'end' as const, cell: (r: OrderView) => <Money value={r.vTotalCost} currency="USD" /> }] : []),
    ...(actor.field('balance.view') ? [
      { key: 'w', header: 'سعر البيع', sortKey: 'salePrice', align: 'end' as const, cell: (r: OrderView) => <Money value={Number(r.salePrice) ? r.salePrice : null} currency={r.dealCurrency} /> },
      { key: 'ac', header: 'المتبقي', sortKey: 'acRemaining', align: 'end' as const, cell: (r: OrderView) => Number(r.salePrice) ? <Money value={r.acRemaining} currency={r.dealCurrency} className={Number(r.acRemaining) > 0 ? 'font-bold text-red-700' : 'text-emerald-700'} /> : '—' },
    ] : []),
    ...(actor.field('profit.view') ? [{ key: 'x', header: 'الربح $', align: 'end' as const, defaultHidden: true, cell: (r: OrderView) => <Money value={r.xProfitUsd} currency="USD" /> }] : []),
  ];
  const exportUrl = (format: string) => {
    const p = new URLSearchParams(sp.toString());
    p.set('format', format);
    if (selected.size) p.set('ids', [...selected].join(','));
    return `/api/export/orders?${p}`;
  };
  return (
    <div>
      <PageHeader title="الطلبيات / السيارات" description="تصنيف تلقائي حسب الحالة. ابحث برقم الشاصي (كامل أو آخر 6)، اللوت، رقم الطلبية، العميل، الهاتف أو الحاوية."
        actions={actor.can('ORDERS', 'create') && <Button asChild><Link href="/orders/new">+ طلبية جديدة</Link></Button>} />
      <div className="mb-3 flex flex-wrap gap-1 border-b">
        {CATEGORY_TABS.map((t) => (
          <button key={t.category} onClick={() => push({ tab: t.category === 'ALL' ? null : t.category })}
            className={cn('-mb-px flex items-center gap-1 border-b-2 px-3 py-2 text-sm font-semibold', tab === t.category ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {t.labelAr}<span className="num rounded-full bg-muted px-2 text-xs">{counts[t.category] ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input className="max-w-sm" placeholder="بحث…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && push({ q })} />
        <Button variant="outline" onClick={() => push({ q })}>بحث</Button>
        <Button variant="outline" onClick={() => setFilters(true)}><Filter className="h-4 w-4" />فلاتر</Button>
        {['hasBalance', 'unpaidFines', 'overdueAuction'].map((k) => sp.get(k) && <Badge key={k} tone="amber">{k === 'hasBalance' ? 'عليها رصيد' : k === 'unpaidFines' ? 'غرامات غير مدفوعة' : 'متأخرة دفع المزاد'}</Badge>)}
        {[...sp.keys()].some((k) => !['tab', 'page', 'sort', 'dir'].includes(k)) && <Button variant="ghost" onClick={() => router.push(`${pathname}${tab !== 'ALL' ? `?tab=${tab}` : ''}`)}>مسح الفلاتر</Button>}
        <div className="flex-1" />
        {actor.can('ORDERS', 'export') && <><Button variant="outline" size="sm" asChild><a href={exportUrl('xlsx')}>Excel</a></Button><Button variant="outline" size="sm" asChild><a href={exportUrl('pdf')} target="_blank" rel="noreferrer">PDF</a></Button></>}
      </div>
      {selected.size > 0 && actor.can('ORDERS', 'edit') && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 p-2 text-sm">
          <span className="num font-semibold">{selected.size} محدد</span>
          <Button size="sm" onClick={() => setAssign(true)}>ربط بحاوية</Button>
          <Button size="sm" onClick={() => setStatus(true)}>تغيير الحالة</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>إلغاء التحديد</Button>
        </div>
      )}
      <DataTable id="orders" rows={data.rows} rowKey={(r) => r.id} total={data.total} page={data.page} pageSize={data.pageSize} columns={cols}
        onRowClick={(r) => router.push(`/orders/${r.id}`)} selectable={actor.can('ORDERS', 'edit')} selected={selected} onSelectedChange={setSelected} />
      <Dialog open={assign} onOpenChange={setAssign} title={`ربط ${selected.size} سيارة بحاوية`}
        footer={<Button loading={pending} onClick={async () => { if (await submit('POST', '/api/orders/bulk', { op: 'assignContainer', orderIds: [...selected], containerId: container }, { success: 'تم الربط وإعادة توزيع تكلفة الشحن' })) { setAssign(false); setSelected(new Set()); router.refresh(); } }}>تأكيد</Button>}>
        <Field label="الحاوية" hint="اتركه فارغاً لفك الارتباط"><SearchSelect url={(qq) => `/api/search/containers?q=${encodeURIComponent(qq)}`} value={container} onChange={(id) => setContainer(id)} /></Field>
      </Dialog>
      <StatusChanger orderIds={[...selected]} open={status} onOpenChange={setStatus} onDone={() => { setSelected(new Set()); router.refresh(); }} />
      <Dialog open={filters} onOpenChange={setFilters} title="فلاتر الطلبيات">
        {lk && <FiltersForm lk={lk} sp={sp} onApply={(p) => { setFilters(false); push(p); }} />}
      </Dialog>
    </div>
  );
}

function FiltersForm({ lk, sp, onApply }: { lk: NonNullable<ReturnType<typeof useLookups>>; sp: URLSearchParams; onApply: (p: Record<string, string | null>) => void }) {
  const [f, setF] = useState({
    customerId: sp.get('customerId'), containerId: sp.get('containerId'), auctionId: sp.get('auctionId') ?? '', makeId: sp.get('makeId') ?? '', modelYear: sp.get('modelYear') ?? '', portId: sp.get('portId') ?? '',
    from: sp.get('from'), to: sp.get('to'), hasBalance: sp.get('hasBalance') === '1', unpaidFines: sp.get('unpaidFines') === '1', overdueAuction: sp.get('overdueAuction') === '1',
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="العميل"><SearchSelect url={(q) => `/api/search/customers?q=${encodeURIComponent(q)}`} value={f.customerId} onChange={(id) => setF({ ...f, customerId: id })} /></Field>
      <Field label="الحاوية"><SearchSelect url={(q) => `/api/search/containers?q=${encodeURIComponent(q)}`} value={f.containerId} onChange={(id) => setF({ ...f, containerId: id })} /></Field>
      <Field label="المزاد"><Select placeholder="الكل" value={f.auctionId} onChange={(e) => setF({ ...f, auctionId: e.target.value })} options={opts(lk.auctions)} /></Field>
      <Field label="الماركة"><Select placeholder="الكل" value={f.makeId} onChange={(e) => setF({ ...f, makeId: e.target.value })} options={opts(lk.makes)} /></Field>
      <Field label="السنة"><Input dir="ltr" type="number" value={f.modelYear} onChange={(e) => setF({ ...f, modelYear: e.target.value })} /></Field>
      <Field label="الميناء"><Select placeholder="الكل" value={f.portId} onChange={(e) => setF({ ...f, portId: e.target.value })} options={[...opts(lk.portsLoading), ...opts(lk.portsArrival)]} /></Field>
      <Field label="تاريخ الشراء من"><DateInput value={f.from} onChange={(d) => setF({ ...f, from: d })} /></Field>
      <Field label="إلى"><DateInput value={f.to} onChange={(d) => setF({ ...f, to: d })} /></Field>
      <Checkbox checked={f.hasBalance} onChange={(v) => setF({ ...f, hasBalance: v })} label="عليها رصيد مستحق" />
      <Checkbox checked={f.unpaidFines} onChange={(v) => setF({ ...f, unpaidFines: v })} label="عليها غرامات غير مدفوعة" />
      <Checkbox checked={f.overdueAuction} onChange={(v) => setF({ ...f, overdueAuction: v })} label="تجاوزت موعد دفع المزاد" />
      <div className="sm:col-span-2"><Button onClick={() => onApply({ customerId: f.customerId, containerId: f.containerId, auctionId: f.auctionId || null, makeId: f.makeId || null, modelYear: f.modelYear || null, portId: f.portId || null, from: f.from, to: f.to, hasBalance: f.hasBalance ? '1' : null, unpaidFines: f.unpaidFines ? '1' : null, overdueAuction: f.overdueAuction ? '1' : null })}>تطبيق</Button></div>
    </div>
  );
}
