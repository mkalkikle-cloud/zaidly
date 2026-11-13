'use client';
import { useState } from 'react';
import { Button } from '../components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { ConfirmDialog, Dialog } from '../components/dialog';
import { Money } from '../components/money-display';
import { FineForm } from '../forms/fine-form';
import { useActor } from '../lib/actor-context';
import { useLookups } from '../lib/lookups';
import { useSubmit } from '../lib/hooks';
import { formatDate } from '@/domain/dates';
import type { OrderView } from './types';

export const FINE_STATUS: Record<string, ['amber' | 'green' | 'gray', string]> = { PENDING: ['amber', 'غير مدفوعة'], PAID: ['green', 'مدفوعة'], WAIVED: ['gray', 'معفاة'] };

export function FinesSection({ o, onDone }: { o: OrderView; onDone: () => void }) {
  const actor = useActor();
  const lk = useLookups();
  const { submit, pending } = useSubmit();
  const [open, setOpen] = useState(false);
  const [waive, setWaive] = useState<string | null>(null);
  const types = Object.fromEntries((lk?.fineTypes ?? []).map((t) => [t.id, t.labelAr]));
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between"><CardTitle>الغرامات</CardTitle>{actor.can('FINES', 'create') && <Button size="sm" onClick={() => setOpen(true)}>+ غرامة</Button>}</CardHeader>
      <CardContent className="space-y-2">
        {(o.fines ?? []).map((f: OrderView) => (
          <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm">
            <div>
              <p className="font-semibold">{types[f.fineTypeId] ?? 'غرامة'} — <Money value={f.amount} currency={f.currency} /></p>
              <p className="text-xs text-muted-foreground"><span className="num">{formatDate(f.businessDate.slice(0, 10))}</span> · على {f.chargedTo === 'COMPANY' ? 'الشركة' : 'العميل'}{f.waiveReason && ` · إعفاء: ${f.waiveReason}`}{f.note && ` · ${f.note}`}</p>
            </div>
            <div className="flex items-center gap-1">
              <Badge tone={FINE_STATUS[f.status]![0]}>{FINE_STATUS[f.status]![1]}</Badge>
              {f.attachmentId && <a className="text-xs text-primary underline" href={`/api/files/${f.attachmentId}`} target="_blank" rel="noreferrer">المرفق</a>}
              {f.status !== 'WAIVED' && actor.can('FINES', 'edit') && <Button size="sm" variant="ghost" onClick={async () => { if (await submit('POST', `/api/fines/${f.id}`, { op: 'paid', paid: f.status !== 'PAID' })) onDone(); }}>{f.status === 'PAID' ? 'غير مدفوعة' : 'تعليم مدفوعة'}</Button>}
              {f.status !== 'WAIVED' && actor.isAdmin && <Button size="sm" variant="outline" onClick={() => setWaive(f.id)}>إعفاء</Button>}
            </div>
          </div>
        ))}
        {(o.fines ?? []).length === 0 && <p className="text-center text-sm text-muted-foreground">لا توجد غرامات.</p>}
      </CardContent>
      <Dialog wide open={open} onOpenChange={setOpen} title="غرامة جديدة"><FineForm orderId={o.id} hasCustomer={!!o.customerId} onSaved={() => { setOpen(false); onDone(); }} /></Dialog>
      <ConfirmDialog open={!!waive} onOpenChange={(v) => !v && setWaive(null)} requireReason title="إعفاء من الغرامة" message="سيتم عكس قيد الغرامة وتحديث التكلفة/الرصيد. الإعفاء يُسجل في سجل العمليات." loading={pending}
        onConfirm={async (reason) => { if (waive && (await submit('POST', `/api/fines/${waive}`, { op: 'waive', reason }, { success: 'تم الإعفاء' }))) { setWaive(null); onDone(); } }} />
    </Card>
  );
}
