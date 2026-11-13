'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader, Stat } from '@/ui/components/card';
import { Dialog } from '@/ui/components/dialog';
import { Money } from '@/ui/components/money-display';
import { ContainerForm } from '@/ui/forms/container-form';
import { ContainerStatusChanger } from '@/ui/forms/container-status';
import { PhotoGallery } from '@/ui/forms/photo-gallery';
import { useActor } from '@/ui/lib/actor-context';
import { formatDate } from '@/domain/dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = any;

export function ContainerDetail({ c, labels, days }: { c: C; labels: Record<string, string>; days: number | null }) {
  const actor = useActor();
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const canCost = c.amountUsd !== null;
  const allocBy: Record<string, { amountUsd: string; finesUsd: string }> = Object.fromEntries((c.allocations ?? []).map((a: C) => [a.orderId, a]));
  const METHOD: Record<string, string> = { EQUAL: 'بالتساوي', BY_VALUE: 'حسب القيمة', MANUAL: 'يدوي' };
  return (
    <div className="space-y-4">
      <PageHeader title={`الحاوية ${c.containerNo}`} description={`${c.shippingLine?.name ?? 'خط ملاحة غير محدد'} · ${labels[c.portOfLoadingId] ?? '—'} ← ${labels[c.portOfArrivalId] ?? '—'}`}
        actions={<>
          {actor.can('CONTAINERS', 'edit') && <Button variant="outline" onClick={() => setEdit(true)}>تعديل</Button>}
          {actor.can('CONTAINERS', 'print') && <Button variant="outline" asChild><a href={`/api/documents/manifest/${c.id}`} target="_blank" rel="noreferrer">بيان الحاوية PDF</a></Button>}
        </>} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="الحالة" value={labels[c.statusId] ?? '—'} />
        <Stat label="ETD / ETA" value={<span className="num">{formatDate(c.etd?.slice(0, 10))} / {formatDate(c.eta?.slice(0, 10))}</span>} />
        <Stat label="أيام حتى الوصول" value={days ?? '—'} />
        <Stat label="عدد السيارات" value={c.orders.length} />
        {canCost && <Stat label="تكلفة الشحن" value={<Money value={c.amountUsd} currency="USD" />} sub={`التوزيع: ${METHOD[c.allocationMethod]}${c.currency === 'LYD' ? ` · أصلها ${c.totalShippingCost} د.ل` : ''}`} />}
      </div>
      {actor.can('CONTAINERS', 'edit') && <ContainerStatusChanger containerId={c.id} currentStatusId={c.statusId} version={c.version} onDone={() => router.refresh()} />}
      <Card>
        <CardHeader><CardTitle>السيارات في الحاوية</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-muted"><tr><th className="p-2 text-start">الطلبية</th><th className="p-2 text-start">السيارة</th><th className="p-2 text-start">VIN</th><th className="p-2 text-start">العميل</th><th className="p-2 text-start">الحالة</th>{canCost && <><th className="p-2 text-end">حصة الشحن</th><th className="p-2 text-end">غرامات الحاوية</th></>}</tr></thead>
            <tbody>
              {c.orders.map((o: C) => (
                <tr key={o.id} className="border-t hover:bg-accent/50">
                  <td className="p-2"><Link className="num font-bold text-primary" href={`/orders/${o.id}`}>{o.orderNo}</Link></td>
                  <td className="p-2">{o.modelText} {o.modelYear}</td>
                  <td className="num p-2">{o.vin}</td>
                  <td className="p-2">{o.customer?.name ?? <Badge tone="gray">مخزون</Badge>}</td>
                  <td className="p-2"><Badge>{o.status.nameAr}</Badge></td>
                  {canCost && <><td className="p-2 text-end"><Money value={allocBy[o.id]?.amountUsd ?? '0'} currency="USD" /></td><td className="p-2 text-end"><Money value={allocBy[o.id]?.finesUsd ?? '0'} currency="USD" /></td></>}
                </tr>
              ))}
              {c.orders.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">لا توجد سيارات. اربط السيارات من صفحة الطلبيات (إجراء جماعي) أو من صفحة السيارة.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>
      {c.notes && <Card><CardContent className="p-4 text-sm">{c.notes}</CardContent></Card>}
      <PhotoGallery ownerType="CONTAINER" ownerId={c.id} />
      <Dialog wide open={edit} onOpenChange={setEdit} title="تعديل الحاوية">
        <ContainerForm initial={{ id: c.id, version: c.version, containerNo: c.containerNo, bookingNo: c.bookingNo ?? '', shippingLineSupplierId: c.shippingLineSupplierId ?? '', portOfLoadingId: c.portOfLoadingId ?? '', portOfArrivalId: c.portOfArrivalId ?? '', etd: c.etd?.slice(0, 10) ?? null, eta: c.eta?.slice(0, 10) ?? null, statusId: c.statusId, totalShippingCost: c.totalShippingCost ?? '', currency: c.currency, exchangeRate: c.exchangeRate ?? '', costBusinessDate: c.costBusinessDate?.slice(0, 10) ?? null, allocationMethod: c.allocationMethod, notes: c.notes ?? '' }}
          cars={c.orders.map((o: C) => ({ id: o.id, orderNo: o.orderNo, share: allocBy[o.id]?.amountUsd ? Number(allocBy[o.id]!.amountUsd).toFixed(2) : '0' }))}
          onSaved={() => { setEdit(false); router.refresh(); }} />
      </Dialog>
    </div>
  );
}
