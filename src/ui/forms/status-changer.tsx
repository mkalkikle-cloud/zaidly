'use client';
import { useState } from 'react';
import { Button } from '../components/button';
import { Dialog } from '../components/dialog';
import { Checkbox, Field, Input, Select } from '../components/input';
import { DateTimeInput, nowTripoliIso } from '../components/datetime-input';
import { useActor } from '../lib/actor-context';
import { useLookups } from '../lib/lookups';
import { api, ApiError, newIdempotencyKey } from '../lib/api-client';
import { toast } from 'sonner';

/** Change status for one order or for a selection (bulk). Handles backward-confirm and balance-due override. */
export function StatusChanger({ orderIds, currentStatusId, open, onOpenChange, onDone }: { orderIds: string[]; currentStatusId?: string; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const actor = useActor();
  const lk = useLookups();
  const [f, setF] = useState({ statusId: '', businessAt: nowTripoliIso(), locationText: '', note: '', visibleToCustomer: true });
  const [needs, setNeeds] = useState<{ backward?: string; override?: string } | null>(null);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const bulk = orderIds.length > 1;
  const save = async (extra: { confirmBackward?: boolean; overrideReason?: string } = {}) => {
    setPending(true);
    try {
      const body = { ...f, locationText: f.locationText || null, note: f.note || null, ...extra };
      if (bulk) await api('POST', '/api/orders/bulk-status', { ...body, orderIds }, { idempotencyKey: newIdempotencyKey() });
      else await api('POST', `/api/orders/${orderIds[0]}/status`, body, { idempotencyKey: newIdempotencyKey() });
      toast.success('تم تغيير الحالة');
      setNeeds(null);
      setReason('');
      onOpenChange(false);
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'BACKWARD') setNeeds({ backward: e.message });
      else if (e instanceof ApiError && e.code === 'BALANCE_DUE') setNeeds({ override: e.message });
      else toast.error(e instanceof ApiError ? e.message : 'تعذر الحفظ');
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={bulk ? `تغيير حالة ${orderIds.length} سيارة` : 'تغيير حالة السيارة'}
      footer={<>
        {needs ? (
          <Button variant="destructive" loading={pending} disabled={!actor.isAdmin || reason.trim().length < 3} onClick={() => save({ confirmBackward: !!needs.backward, overrideReason: reason })}>تأكيد مع السبب (مدير)</Button>
        ) : <Button loading={pending} disabled={!f.statusId} onClick={() => save()}>حفظ</Button>}
      </>}>
      {lk && (
        <div className="grid gap-3">
          <Field label="الحالة الجديدة" required><Select placeholder="اختر" value={f.statusId} onChange={(e) => { setF({ ...f, statusId: e.target.value }); setNeeds(null); }} options={lk.statuses.filter((s) => s.id !== currentStatusId).map((s) => ({ value: s.id, label: s.nameAr }))} /></Field>
          <Field label="التاريخ والوقت"><DateTimeInput value={f.businessAt} onChange={(v) => setF({ ...f, businessAt: v })} /></Field>
          <Field label="الموقع الحالي" hint="مثال: ساحة Savannah GA، ميناء مصراتة، في الطريق إلى سبها"><Input value={f.locationText} onChange={(e) => setF({ ...f, locationText: e.target.value })} /></Field>
          <Field label="ملاحظة"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          <Checkbox checked={f.visibleToCustomer} onChange={(v) => setF({ ...f, visibleToCustomer: v })} label="تظهر للعميل في صفحة التتبع" />
          {needs && (
            <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
              <p className="font-semibold text-amber-900">{needs.backward ?? needs.override}</p>
              {actor.isAdmin ? <Field label="سبب التجاوز" required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field> : <p>هذا الإجراء يتطلب المدير.</p>}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
