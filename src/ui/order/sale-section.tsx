'use client';
import { useState } from 'react';
import { Button } from '../components/button';
import { Card, CardContent } from '../components/card';
import { ConfirmDialog, Dialog } from '../components/dialog';
import { Field, Input } from '../components/input';
import { DateInput } from '../components/date-input';
import { useActor } from '../lib/actor-context';
import { useSubmit } from '../lib/hooks';
import { todayTripoli, formatDate } from '@/domain/dates';
import type { OrderView } from './types';

export function SaleSection({ o, onDone }: { o: OrderView; onDone: () => void }) {
  const actor = useActor();
  const { submit, pending } = useSubmit();
  const [confirm, setConfirm] = useState(false);
  const [date, setDate] = useState<string | null>(todayTripoli());
  const [cancel, setCancel] = useState(false);
  const [redate, setRedate] = useState(false);
  const [reason, setReason] = useState('');
  if (o.salePrice === null || !actor.can('ORDERS', 'edit')) return null;
  const sold = o.saleStatus === 'CONFIRMED';
  return (
    <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="text-sm">
        {sold ? <p>✅ البيع مؤكد بتاريخ <span className="num font-bold">{formatDate(o.saleBusinessDate?.slice(0, 10))}</span> — تم تسجيل الإيراد وتكلفة السيارة المباعة في الحسابات.</p>
          : <p>لم يتم تأكيد البيع بعد. الدفعات الحالية مسجلة كعربون (دفعات مقدمة). عند التأكيد تُسجل الإيرادات والتكلفة ويُخصم العربون من الذمة تلقائياً.</p>}
      </div>
      <div className="flex gap-2">
        {!sold && <Button disabled={!o.customerId || !Number(o.salePrice)} onClick={() => setConfirm(true)}>تأكيد البيع</Button>}
        {sold && actor.cap('date.change_any') && <Button variant="outline" onClick={() => setRedate(true)}>تغيير تاريخ البيع</Button>}
        {sold && actor.isAdmin && <Button variant="destructive" onClick={() => setCancel(true)}>إلغاء البيع</Button>}
      </div>
      <Dialog open={confirm} onOpenChange={setConfirm} title="تأكيد البيع"
        footer={<Button loading={pending} onClick={async () => { if (await submit('POST', `/api/orders/${o.id}/sale`, { op: 'confirm', businessDate: date, version: o.version }, { success: 'تم تأكيد البيع والترحيل' })) { setConfirm(false); onDone(); } }}>تأكيد</Button>}>
        <Field label="تاريخ البيع"><DateInput value={date} onChange={setDate} /></Field>
      </Dialog>
      <Dialog open={redate} onOpenChange={setRedate} title="تغيير تاريخ البيع (مدير)"
        footer={<Button loading={pending} disabled={reason.trim().length < 3} onClick={async () => { if (await submit('POST', `/api/orders/${o.id}/sale`, { op: 'changeDate', businessDate: date, reason }, { success: 'تم تغيير التاريخ وإعادة تأريخ القيود' })) { setRedate(false); onDone(); } }}>حفظ</Button>}>
        <div className="grid gap-3"><Field label="التاريخ الجديد"><DateInput value={date} onChange={setDate} /></Field><Field label="السبب" required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
      </Dialog>
      <ConfirmDialog open={cancel} onOpenChange={setCancel} destructive requireReason title="إلغاء البيع" confirmLabel="إلغاء البيع"
        message="سيتم عكس قيود الإيراد وتكلفة السيارة المباعة، وتعود دفعات العميل عربوناً يمكن ردّه أو نقله." loading={pending}
        onConfirm={async (r) => { if (await submit('POST', `/api/orders/${o.id}/sale`, { op: 'cancel', reason: r }, { success: 'تم إلغاء البيع' })) { setCancel(false); onDone(); } }} />
    </CardContent></Card>
  );
}
