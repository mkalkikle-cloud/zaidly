'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, EmptyState, PageHeader } from '@/ui/components/card';
import { Dialog } from '@/ui/components/dialog';
import { Field, Input, Select, Textarea } from '@/ui/components/input';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { formatDateTime } from '@/domain/dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
const KIND: Record<string, string> = { CALCULATOR: 'من الحاسبة', FIND_CAR: 'دورلي على سيارة', LISTING: 'حجز من السوق', CONTACT: 'تواصل' };
const STATUS: Record<string, { label: string; tone: 'amber' | 'blue' | 'gray' }> = { NEW: { label: 'جديد', tone: 'amber' }, CONTACTED: { label: 'تم التواصل', tone: 'blue' }, CLOSED: { label: 'مغلق', tone: 'gray' } };
const PAYLOAD_AR: Record<string, string> = {
  auction: 'المزاد', bidUsd: 'سعر المزايدة $', lot: 'اللوت', yard: 'الساحة', warehouse: 'المستودع', load: 'التحميل (سيارات في الحاوية)', totalUsd: 'الإجمالي $', totalLyd: 'الإجمالي د.ل',
  budget: 'الميزانية', currency: 'العملة', type: 'النوع', use: 'الغرض', yearFrom: 'من سنة', car: 'السيارة', priceUsd: 'السعر $',
};

export function RequestsClient({ data, status }: { data: { rows: R[]; counts: Record<string, number> }; status: string }) {
  const actor = useActor();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [edit, setEdit] = useState<R | null>(null);
  const go = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v); else p.delete(k);
    router.push(`${pathname}?${p.toString()}`);
  };
  const tabs: Array<[string, string]> = [['NEW', `جديدة (${data.counts.NEW ?? 0})`], ['CONTACTED', `تم التواصل (${data.counts.CONTACTED ?? 0})`], ['CLOSED', 'مغلقة'], ['ALL', 'الكل']];
  return (
    <div>
      <PageHeader title="طلبات الموقع" description="الطلبات اللي يبعتوها الزوار من الحاسبة و«دورلي على سيارة» وحجز سيارات السوق" actions={<Button variant="outline" asChild><a href="/" target="_blank" rel="noreferrer">فتح الموقع</a></Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {tabs.map(([s, l]) => <Button key={s} size="sm" variant={status === s ? 'default' : 'outline'} onClick={() => go({ status: s })}>{l}</Button>)}
        <Select className="w-48" value={sp.get('kind') ?? ''} placeholder="كل الأنواع" options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} onChange={(e) => go({ kind: e.target.value || null })} />
        <Input className="max-w-xs" placeholder="بحث بالاسم أو الهاتف أو الرقم" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go({ q: q || null })} />
      </div>
      {data.rows.length === 0 ? <EmptyState title="ما فيش طلبات" description="الطلبات الجديدة توصل هنا وتوصلك إشعار." /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.rows.map((r) => (
            <Card key={r.id}>
              <CardContent className="space-y-2 p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num font-bold">{r.requestNo}</span><Badge tone="blue">{KIND[r.kind]}</Badge><Badge tone={STATUS[r.status]!.tone}>{STATUS[r.status]!.label}</Badge>
                  <span className="text-xs text-muted-foreground">{formatDateTime(new Date(r.createdAt))}</span>
                </div>
                <p className="font-semibold">{r.name} · <span className="num">{r.phone}</span></p>
                {r.orderNo && <p>السيارة: <Link className="num underline" href={`/orders/${r.orderId}`}>{r.orderNo}</Link></p>}
                {Object.entries(r.payload ?? {}).filter(([, v]) => v !== null && v !== '').length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded bg-muted p-2 text-xs">
                    {Object.entries(r.payload).filter(([, v]) => v !== null && v !== '').map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{PAYLOAD_AR[k] ?? k}</dt><dd className="num text-right font-semibold">{String(v)}</dd></div>)}
                  </dl>
                )}
                {r.message && <p className="whitespace-pre-line rounded border p-2">{r.message}</p>}
                {r.staffNote && <p className="text-xs text-muted-foreground">ملاحظة الموظف: {r.staffNote}</p>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" asChild><a href={`https://wa.me/${r.whatsapp}?text=${encodeURIComponent(`أهلاً ${r.name}، معاك زايدلي بخصوص طلبك ${r.requestNo}.`)}`} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />رد على واتساب</a></Button>
                  {actor.can('WEBSITE', 'edit') && <Button size="sm" variant="outline" onClick={() => setEdit(r)}>تحديث الحالة</Button>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {edit && <UpdateDialog r={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); router.refresh(); }} />}
    </div>
  );
}

function UpdateDialog({ r, onClose, onDone }: { r: R; onClose: () => void; onDone: () => void }) {
  const { submit, pending } = useSubmit();
  const [status, setStatus] = useState(r.status === 'NEW' ? 'CONTACTED' : r.status);
  const [note, setNote] = useState(r.staffNote ?? '');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`تحديث الطلب ${r.requestNo}`}
      footer={<Button loading={pending} onClick={async () => { if (await submit('PUT', `/api/website/requests/${r.id}`, { status, staffNote: note || null, version: r.version }, { success: 'تم الحفظ' })) onDone(); }}>حفظ</Button>}>
      <div className="space-y-3">
        <Field label="الحالة"><Select value={status} options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))} onChange={(e) => setStatus(e.target.value)} /></Field>
        <Field label="ملاحظة (داخلية)"><Textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
