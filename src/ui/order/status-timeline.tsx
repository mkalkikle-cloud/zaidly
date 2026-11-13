'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '../components/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Dialog } from '../components/dialog';
import { Checkbox, Field, Input } from '../components/input';
import { DateTimeInput } from '../components/datetime-input';
import { useActor } from '../lib/actor-context';
import { useSubmit } from '../lib/hooks';
import { formatDateTime } from '@/domain/dates';
import type { OrderView } from './types';

export function StatusTimeline({ o }: { o: OrderView }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const [edit, setEdit] = useState<OrderView | null>(null);
  return (
    <Card>
      <CardHeader><CardTitle>سجل الحالات والمواقع</CardTitle></CardHeader>
      <CardContent>
        <ol className="relative space-y-3 border-r-2 border-muted pr-4">
          {o.statusHistory.map((h: OrderView) => (
            <li key={h.id} className="relative">
              <span className="absolute -right-[23px] top-1 h-3 w-3 rounded-full bg-primary" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{h.status.nameAr} {h.source === 'CASCADE' && <span className="text-xs text-muted-foreground">(من الحاوية)</span>}</p>
                  <p className="text-xs text-muted-foreground"><span className="num">{formatDateTime(new Date(h.businessAt))}</span>{h.locationText && ` · ${h.locationText}`}{h.note && ` · ${h.note}`}</p>
                  {h.overrideReason && <p className="text-xs text-amber-800">تجاوز: {h.overrideReason}</p>}
                </div>
                <div className="flex items-center gap-1">
                  {h.visibleToCustomer ? <Eye className="h-4 w-4 text-emerald-600" aria-label="ظاهر للعميل" /> : <EyeOff className="h-4 w-4 text-muted-foreground" aria-label="مخفي عن العميل" />}
                  {actor.can('ORDERS', 'edit') && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...h, reason: '' })}>تعديل</Button>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)} title="تعديل سجل الحالة"
        footer={edit && <Button loading={pending} onClick={async () => {
          if (await submit('PUT', `/api/status-history/${edit.id}`, { businessAt: edit.businessAt, locationText: edit.locationText || null, note: edit.note || null, visibleToCustomer: edit.visibleToCustomer, version: edit.version, reason: edit.reason || null }, { success: 'تم الحفظ' })) { setEdit(null); router.refresh(); }
        }}>حفظ</Button>}>
        {edit && (
          <div className="grid gap-3">
            <Field label="التاريخ والوقت" hint="تغيير التاريخ خارج النطاق المسموح للمدير فقط ويتطلب سبباً"><DateTimeInput value={edit.businessAt} onChange={(v) => setEdit({ ...edit, businessAt: v })} /></Field>
            <Field label="سبب تغيير التاريخ"><Input value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></Field>
            <Field label="الموقع"><Input value={edit.locationText ?? ''} onChange={(e) => setEdit({ ...edit, locationText: e.target.value })} /></Field>
            <Field label="ملاحظة"><Input value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field>
            <Checkbox checked={edit.visibleToCustomer} onChange={(v) => setEdit({ ...edit, visibleToCustomer: v })} label="ظاهر للعميل" />
          </div>
        )}
      </Dialog>
    </Card>
  );
}
