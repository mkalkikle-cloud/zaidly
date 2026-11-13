'use client';
import { useEffect, useState } from 'react';
import { Button } from '../components/button';
import { Card, CardContent } from '../components/card';
import { Dialog } from '../components/dialog';
import { Checkbox, Field, Input, Select } from '../components/input';
import { DateTimeInput, nowTripoliIso } from '../components/datetime-input';
import { useLookups, opts } from '../lib/lookups';
import { useActor } from '../lib/actor-context';
import { api } from '../lib/api-client';
import { useSubmit } from '../lib/hooks';

export function ContainerStatusChanger({ containerId, currentStatusId, version, onDone }: { containerId: string; currentStatusId: string; version: number; onDone: () => void }) {
  const lk = useLookups();
  const actor = useActor();
  const { submit, pending } = useSubmit<{ updated: number }>();
  const [statusId, setStatusId] = useState('');
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ target: { nameAr: string } | null; cars: Array<{ id: string; orderNo: string; from: string }> } | null>(null);
  const [f, setF] = useState({ cascade: true, businessAt: nowTripoliIso(), locationText: '', note: '', visibleToCustomer: true });
  useEffect(() => {
    if (!statusId) return;
    api<typeof preview>('GET', `/api/containers/${containerId}/status?statusId=${statusId}`).then(setPreview).catch(() => setPreview(null));
  }, [statusId, containerId]);
  if (!lk) return null;
  return (
    <Card><CardContent className="flex flex-wrap items-end gap-2 p-4">
      <Field label="تغيير حالة الحاوية"><Select placeholder="اختر الحالة الجديدة" value={statusId} onChange={(e) => setStatusId(e.target.value)} options={opts(lk.containerStatuses.filter((s) => s.id !== currentStatusId))} /></Field>
      <Button disabled={!statusId} onClick={() => setOpen(true)}>متابعة</Button>
      <Dialog open={open} onOpenChange={setOpen} title="تغيير حالة الحاوية"
        footer={<Button loading={pending} onClick={async () => {
          const r = await submit('POST', `/api/containers/${containerId}/status`, { statusId, version, ...f, cascade: f.cascade && !!preview?.target, locationText: f.locationText || null, note: f.note || null }, { success: 'تم تغيير حالة الحاوية' });
          if (r) { setOpen(false); setStatusId(''); onDone(); }
        }}>تأكيد</Button>}>
        <div className="space-y-3 text-sm">
          <Field label="التاريخ والوقت"><DateTimeInput value={f.businessAt} onChange={(v) => setF({ ...f, businessAt: v })} /></Field>
          {preview?.target && actor.can('ORDERS', 'edit') ? (
            <div className="rounded border p-3">
              <Checkbox checked={f.cascade} onChange={(v) => setF({ ...f, cascade: v })} label={`تحديث حالة سيارات الحاوية إلى «${preview.target.nameAr}» (${preview.cars.length} سيارة)`} />
              {f.cascade && preview.cars.length > 0 && <ul className="num mt-2 max-h-40 list-disc overflow-y-auto pr-5 text-xs">{preview.cars.map((c) => <li key={c.id}>{c.orderNo} (من: {c.from})</li>)}</ul>}
              {f.cascade && <>
                <Field label="الموقع"><Input value={f.locationText} onChange={(e) => setF({ ...f, locationText: e.target.value })} /></Field>
                <Checkbox checked={f.visibleToCustomer} onChange={(v) => setF({ ...f, visibleToCustomer: v })} label="تظهر للعميل في صفحة التتبع" />
              </>}
            </div>
          ) : <p className="text-muted-foreground">لن تتغير حالات السيارات.</p>}
        </div>
      </Dialog>
    </CardContent></Card>
  );
}
