'use client';
import { useState } from 'react';
import { Printer, Share2 } from 'lucide-react';
import { Button } from '../components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Dialog } from '../components/dialog';
import { Money } from '../components/money-display';
import { PaymentForm } from '../forms/payment-form';
import { DeleteEntityButton } from '../forms/delete-entity';
import { useActor } from '../lib/actor-context';
import { api } from '../lib/api-client';
import { formatDate } from '@/domain/dates';
import type { OrderView } from './types';

export function PaymentsSection({ o, onDone }: { o: OrderView; onDone: () => void }) {
  const actor = useActor();
  const [open, setOpen] = useState(false);
  if (o.payments === null) return null;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between"><CardTitle>الدفعات</CardTitle>
        {actor.can('PAYMENTS', 'create') && o.customerId && <Button size="sm" onClick={() => setOpen(true)}>+ دفعة</Button>}</CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-muted"><tr><th className="p-2 text-start">الإيصال</th><th className="p-2 text-start">التاريخ</th><th className="p-2 text-end">المبلغ</th><th className="p-2 text-end">بعملة الصفقة</th><th className="p-2" /></tr></thead>
          <tbody>
            {o.payments.map((p: OrderView) => {
              const deal = p.kind === 'REFUND' ? `-${p.amountInDealCurrency}` : p.allocations.reduce((s: number, a: OrderView) => s + Number(a.amountInDealCurrency), 0).toFixed(2);
              return (
                <tr key={p.id} className="border-t">
                  <td className="num p-2">{p.receiptNo} {p.kind === 'REFUND' && <Badge tone="red">ردّ</Badge>}</td>
                  <td className="num p-2">{formatDate(p.businessDate.slice(0, 10))}</td>
                  <td className="p-2 text-end"><Money value={p.amount} currency={p.currency} /><span className="num block text-[10px] text-muted-foreground">@ {p.exchangeRate}</span></td>
                  <td className="p-2 text-end"><Money value={deal} currency={o.dealCurrency} /></td>
                  <td className="flex justify-end gap-1 p-2">
                    {actor.can('PAYMENTS', 'print') && <Button size="sm" variant="ghost" asChild><a href={`/api/documents/receipt/${p.id}`} target="_blank" rel="noreferrer" title="طباعة الإيصال"><Printer className="h-4 w-4" /></a></Button>}
                    {actor.can('PAYMENTS', 'print') && <Button size="sm" variant="ghost" title="إرسال عبر واتساب" onClick={async () => { const r = await api<{ whatsapp: string }>('GET', `/api/documents/share?kind=RECEIPT&id=${p.id}`); window.open(r.whatsapp, '_blank'); }}><Share2 className="h-4 w-4" /></Button>}
                    {actor.can('PAYMENTS', 'delete') && <DeleteEntityButton size="sm" entityType="Payment" entityId={p.id} label={`الدفعة ${p.receiptNo}`} onDone={onDone} />}
                  </td>
                </tr>
              );
            })}
            {o.payments.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">لا توجد دفعات.</td></tr>}
          </tbody>
        </table>
      </CardContent>
      <Dialog wide open={open} onOpenChange={setOpen} title={`دفعة على ${o.orderNo}`}>
        <PaymentForm draftKey={`pay-${o.id}`} lockCustomer lockOrder initial={{ customerId: o.customerId, customerLabel: o.customer?.name, orderId: o.id, orderLabel: o.orderNo, currency: o.dealCurrency }}
          onSaved={(p) => { setOpen(false); onDone(); window.open(`/api/documents/receipt/${p.id}`, '_blank'); }} />
      </Dialog>
    </Card>
  );
}
