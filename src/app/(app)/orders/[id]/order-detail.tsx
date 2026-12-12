'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, PageHeader } from '@/ui/components/card';
import { Dialog } from '@/ui/components/dialog';
import { OrderForm } from '@/ui/forms/order-form';
import { StatusChanger } from '@/ui/forms/status-changer';
import { PhotoGallery } from '@/ui/forms/photo-gallery';
import { FormulaPanel } from '@/ui/order/formula-panel';
import { CostsSection } from '@/ui/order/costs-section';
import { StatusTimeline } from '@/ui/order/status-timeline';
import { SaleSection } from '@/ui/order/sale-section';
import { PaymentsSection } from '@/ui/order/payments-section';
import { DiscountsSection } from '@/ui/order/discounts-section';
import { FinesSection } from '@/ui/order/fines-section';
import { DomesticSection } from '@/ui/order/domestic-section';
import { DocumentsMenu } from '@/ui/order/documents-menu';
import { TrackingShare } from '@/ui/order/tracking-share';
import { ListingSection } from '@/ui/order/listing-section';
import { DeleteEntityButton } from '@/ui/forms/delete-entity';
import { HistoryTimeline } from '@/ui/forms/history-timeline';
import { useActor } from '@/ui/lib/actor-context';
import { formatDate } from '@/domain/dates';
import type { OrderView } from '@/ui/order/types';

export function OrderDetail({ o, labels }: { o: OrderView; labels: Record<string, string> }) {
  const actor = useActor();
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [status, setStatus] = useState(false);
  const refresh = () => router.refresh();
  return (
    <div className="space-y-4">
      <PageHeader
        title={`${o.orderNo} — ${labels[o.makeId] ?? ''} ${o.modelText ?? ''} ${o.modelYear}`}
        description={`VIN ${o.vin} · لوت ${o.lotNo} · ${labels[o.auctionId] ?? ''}`}
        actions={<>
          {actor.can('ORDERS', 'edit') && <Button onClick={() => setStatus(true)}>تغيير الحالة</Button>}
          {actor.can('ORDERS', 'edit') && <Button variant="outline" onClick={() => setEdit(true)}>تعديل البيانات</Button>}
          <DocumentsMenu o={o} />
          {actor.can('TRACKING', 'view') && <TrackingShare o={o} />}
          {actor.can('ORDERS', 'delete') && <DeleteEntityButton entityType="Order" entityId={o.id} label={`الطلبية ${o.orderNo}`} onDone={() => router.push('/orders')} />}
        </>} />
      <div className="flex flex-wrap gap-2 text-sm">
        <Badge tone="blue">{o.status.nameAr}</Badge>
        {o.currentLocationText && <Badge tone="gray">📍 {o.currentLocationText}</Badge>}
        {o.container ? <Link href={`/containers/${o.container.id}`}><Badge tone="amber">حاوية {o.container.containerNo}</Badge></Link> : <Badge tone="gray">بدون حاوية</Badge>}
        {o.customer ? <Link href={`/customers/${o.customer.id}`}><Badge tone="green">{o.customer.name}</Badge></Link> : <Badge tone="gray">سيارة مخزون (بدون عميل)</Badge>}
        <Badge tone="gray">تاريخ الشراء {formatDate(o.purchaseDate.slice(0, 10))}</Badge>
        {o.yardLocation && <Badge tone="gray">{o.yardLocation}</Badge>}
        {labels[o.damageTypeId] && <Badge tone="gray">الضرر: {labels[o.damageTypeId]}</Badge>}
        {o.salesEmployee && <Badge tone="gray">البائع: {o.salesEmployee.fullName}</Badge>}
      </div>
      <FormulaPanel o={o} />
      <SaleSection o={o} onDone={refresh} />
      <div className="grid gap-4 xl:grid-cols-2">
        <PaymentsSection o={o} onDone={refresh} />
        <div className="space-y-4">
          <DiscountsSection o={o} onDone={refresh} />
          <FinesSection o={o} onDone={refresh} />
        </div>
      </div>
      <CostsSection o={o} />
      <div className="grid gap-4 xl:grid-cols-2">
        <StatusTimeline o={o} />
        <DomesticSection o={o} onDone={refresh} />
      </div>
      <ListingSection key={o.version} o={o} onDone={refresh} />
      <PhotoGallery ownerType="ORDER" ownerId={o.id} />
      {o.internalNotes && <Card><CardContent className="p-4 text-sm"><span className="font-semibold">ملاحظات داخلية: </span>{o.internalNotes}</CardContent></Card>}
      <HistoryTimeline module="ORDERS" entityType="Order" entityId={o.id} />
      <StatusChanger orderIds={[o.id]} currentStatusId={o.statusId} open={status} onOpenChange={setStatus} onDone={refresh} />
      <Dialog wide open={edit} onOpenChange={setEdit} title={`تعديل ${o.orderNo}`}>
        <OrderForm initial={{
          id: o.id, version: o.version, purchaseDate: o.purchaseDate.slice(0, 10), auctionId: o.auctionId, lotNo: o.lotNo, vin: o.vin, modelYear: String(o.modelYear), makeId: o.makeId ?? '',
          modelId: o.modelId ?? '', modelText: o.modelText ?? '', damageTypeId: o.damageTypeId ?? '', yardLocation: o.yardLocation ?? '', containerId: o.containerId, containerLabel: o.container?.containerNo ?? null,
          customerId: o.customerId, customerLabel: o.customer?.name ?? null, portOfArrivalId: o.portOfArrivalId ?? '', dealCurrency: o.dealCurrency, salePrice: o.salePrice ? Number(o.salePrice).toFixed(2) : '',
          salesEmployeeId: o.salesEmployeeId ?? '', internalNotes: o.internalNotes ?? '',
        }} onSaved={(r) => { if (r.warning) alert(r.warning); setEdit(false); refresh(); }} />
      </Dialog>
    </div>
  );
}
