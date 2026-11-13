'use client';
import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { Button } from '../components/button';
import { Dialog } from '../components/dialog';
import { Checkbox } from '../components/input';
import { useActor } from '../lib/actor-context';
import { api } from '../lib/api-client';
import { useSubmit } from '../lib/hooks';
import { formatDateTime } from '@/domain/dates';
import { toast } from 'sonner';
import type { OrderView } from './types';

export function TrackingShare({ o }: { o: OrderView }) {
  const actor = useActor();
  const { submit, pending } = useSubmit<{ token: string }>();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ url: string; whatsapp: string } | null>(null);
  const [views, setViews] = useState<Array<{ id: string; at: string; ip: string | null; via: string }>>([]);
  const [s, setS] = useState({ enabled: o.trackingEnabled, hidePrice: o.trackingHidePrice, hideBalance: o.trackingHideBalance });
  const load = async () => {
    setData(await api('GET', `/api/orders/${o.id}/tracking?op=share`));
    setViews(await api('GET', `/api/orders/${o.id}/tracking?op=views`));
  };
  const save = async (patch: Partial<typeof s> & { regenerate?: boolean }) => {
    const r = await submit('POST', `/api/orders/${o.id}/tracking`, patch, { success: 'تم الحفظ' });
    if (r) { setS({ ...s, ...patch }); await load(); }
  };
  return (
    <>
      <Button variant="outline" onClick={async () => { setOpen(true); await load(); }}><Link2 className="h-4 w-4" />رابط التتبع</Button>
      <Dialog open={open} onOpenChange={setOpen} title="إرسال رابط التتبع للعميل">
        {data && (
          <div className="space-y-3 text-sm">
            <p className="num break-all rounded bg-muted p-2 text-xs" dir="ltr">{data.url}</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={async () => { await navigator.clipboard.writeText(data.url); toast.success('تم نسخ الرابط'); }}>نسخ الرابط</Button>
              <Button variant="outline" asChild><a href={data.whatsapp} target="_blank" rel="noreferrer">إرسال عبر واتساب</a></Button>
              <Button variant="ghost" asChild><a href={data.url} target="_blank" rel="noreferrer">معاينة</a></Button>
            </div>
            {actor.can('TRACKING', 'edit') && (
              <div className="space-y-2 rounded border p-3">
                <Checkbox checked={s.enabled} onChange={(v) => save({ enabled: v })} label="الرابط مفعّل" />
                <Checkbox checked={s.hidePrice} onChange={(v) => save({ hidePrice: v })} label="إخفاء السعر عن العميل" />
                <Checkbox checked={s.hideBalance} onChange={(v) => save({ hideBalance: v })} label="إخفاء المدفوع والمتبقي" />
                <Button size="sm" variant="destructive" loading={pending} onClick={() => { if (confirm('إعادة توليد الرابط ستُبطل الرابط القديم. متابعة؟')) save({ regenerate: true }); }}>إعادة توليد الرابط</Button>
              </div>
            )}
            <div>
              <p className="font-semibold">آخر مشاهدات العميل</p>
              <ul className="max-h-32 overflow-y-auto text-xs">{views.map((v) => <li key={v.id} className="num">{formatDateTime(new Date(v.at))} — {v.ip ?? '—'} {v.via === 'VIN_LOOKUP' ? '(بحث VIN)' : ''}</li>)}</ul>
              {views.length === 0 && <p className="text-xs text-muted-foreground">لم يفتح العميل الرابط بعد.</p>}
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
