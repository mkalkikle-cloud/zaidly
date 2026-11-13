'use client';
import * as DM from '@radix-ui/react-dropdown-menu';
import { FileText } from 'lucide-react';
import { Button } from '../components/button';
import { useActor } from '../lib/actor-context';
import { api } from '../lib/api-client';
import { toast } from 'sonner';
import type { OrderView } from './types';

export function DocumentsMenu({ o }: { o: OrderView }) {
  const actor = useActor();
  if (!actor.can('ORDERS', 'print')) return null;
  const canMoney = actor.field('balance.view');
  const share = async (kind: string) => {
    try { const r = await api<{ whatsapp: string }>('GET', `/api/documents/share?kind=${kind}&id=${o.id}`); window.open(r.whatsapp, '_blank'); } catch (e) { toast.error((e as Error).message); }
  };
  const item = 'flex cursor-pointer items-center justify-between gap-4 rounded px-2 py-2 text-sm outline-none hover:bg-accent';
  return (
    <DM.Root dir="rtl">
      <DM.Trigger asChild><Button variant="outline"><FileText className="h-4 w-4" />المستندات</Button></DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" className="z-50 min-w-64 rounded-md border bg-background p-1 shadow-lg">
          {canMoney && o.saleStatus === 'CONFIRMED' && <DM.Item className={item} onSelect={() => window.open(`/api/documents/order/${o.id}?kind=INVOICE`, '_blank')}>فاتورة البيع <span className="text-xs text-primary" onClick={(e) => { e.stopPropagation(); share('INVOICE'); }}>واتساب</span></DM.Item>}
          {canMoney && o.customerId && <DM.Item className={item} onSelect={() => window.open(`/api/documents/order/${o.id}?kind=PROFORMA`, '_blank')}>فاتورة مبدئية <span className="text-xs text-primary" onClick={(e) => { e.stopPropagation(); share('PROFORMA'); }}>واتساب</span></DM.Item>}
          {o.customerId && <DM.Item className={item} onSelect={() => window.open(`/api/documents/order/${o.id}?kind=DELIVERY_NOTE`, '_blank')}>إذن تسليم</DM.Item>}
          {o.customerId && canMoney && actor.can('CUSTOMERS', 'print') && <DM.Item className={item} onSelect={() => window.open(`/api/documents/statement/${o.customerId}`, '_blank')}>كشف حساب العميل</DM.Item>}
          {o.containerId && actor.can('CONTAINERS', 'print') && <DM.Item className={item} onSelect={() => window.open(`/api/documents/manifest/${o.containerId}`, '_blank')}>بيان الحاوية</DM.Item>}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
