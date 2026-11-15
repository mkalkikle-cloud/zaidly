'use client';
import { useState } from 'react';
import { Button } from '../components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Dialog } from '../components/dialog';
import { Field, Input, Select } from '../components/input';
import { MoneyInput } from '../components/money';
import { Money } from '../components/money-display';
import { useActor } from '../lib/actor-context';
import { useSubmit } from '../lib/hooks';
import type { OrderView } from './types';

const ST: Record<string, ['green' | 'amber' | 'red', string]> = { APPROVED: ['green', 'معتمد'], PENDING: ['amber', 'بانتظار الاعتماد'], REJECTED: ['red', 'مرفوض'] };

export function DiscountsSection({ o, onDone }: { o: OrderView; onDone: () => void }) {
  const actor = useActor();
  const { submit, pending } = useSubmit();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ kind: 'FIXED', value: '', reason: '' });
  if (o.discounts === null) return null;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between"><CardTitle>الخصومات</CardTitle>
        {actor.can('DISCOUNTS', 'create') && Number(o.salePrice) > 0 && <Button size="sm" onClick={() => setOpen(true)}>+ خصم</Button>}</CardHeader>
      <CardContent className="space-y-2">
        {o.discounts.map((d: OrderView) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm">
            <div><Money value={d.amount} currency={o.dealCurrency} /> {d.kind === 'PERCENT' && <span className="num text-xs">({Number(d.value)}%)</span>} — {d.reason}</div>
            <div className="flex items-center gap-1">
              <Badge tone={ST[d.status]![0]}>{ST[d.status]![1]}</Badge>
              {d.status === 'PENDING' && actor.can('DISCOUNTS', 'approve') && <>
                <Button size="sm" loading={pending} onClick={async () => { if (await submit('POST', `/api/discounts/${d.id}`, { approve: true }, { success: 'تم الاعتماد' })) onDone(); }}>اعتماد</Button>
                <Button size="sm" variant="outline" loading={pending} onClick={async () => { const n = prompt('سبب الرفض؟') ?? ''; if (await submit('POST', `/api/discounts/${d.id}`, { approve: false, note: n }, { success: 'تم الرفض' })) onDone(); }}>رفض</Button>
              </>}
            </div>
          </div>
        ))}
        {o.discounts.length === 0 && <p className="text-center text-sm text-muted-foreground">لا توجد خصومات.</p>}
        <p className="text-xs text-muted-foreground">حد خصمك دون اعتماد: {Number(actor.discountLimitUsd) >= 1e9 ? 'بلا حد' : <span className="num">${actor.discountLimitUsd}</span>}. الخصم غير المعتمد لا يؤثر على أي إجمالي.</p>
      </CardContent>
      <Dialog open={open} onOpenChange={setOpen} title="طلب خصم"
        footer={<Button loading={pending} onClick={async () => { if (await submit('POST', '/api/discounts', { orderId: o.id, ...f }, { success: 'تم الحفظ' })) { setOpen(false); setF({ kind: 'FIXED', value: '', reason: '' }); onDone(); } }}>حفظ</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="النوع"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={[{ value: 'FIXED', label: `مبلغ ثابت (${o.dealCurrency})` }, { value: 'PERCENT', label: 'نسبة %' }]} /></Field>
          <Field label="القيمة"><MoneyInput value={f.value} onChange={(v) => setF({ ...f, value: v })} /></Field>
          <Field label="السبب" required className="sm:col-span-2"><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        </div>
      </Dialog>
    </Card>
  );
}
