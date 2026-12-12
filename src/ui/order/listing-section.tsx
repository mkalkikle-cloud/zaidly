'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Store } from 'lucide-react';
import { Button } from '../components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Checkbox, Field, Input, Select, Textarea } from '../components/input';
import { useActor } from '../lib/actor-context';
import { useSubmit } from '../lib/hooks';
import type { OrderView } from './types';

const VERDICTS = [{ value: 'GOOD', label: 'تصلح للسوق الليبي' }, { value: 'CAUTION', label: 'تبي انتباه' }, { value: 'BAD', label: 'ما ننصحوش بيها' }];

/** Offer the car in the public website market (T31). Price shown to visitors is «السعر لين طرابلس» in USD. */
export function ListingSection({ o, onDone }: { o: OrderView; onDone: () => void }) {
  const actor = useActor();
  const { submit, pending } = useSubmit<{ version: number }>();
  const canEdit = actor.can('WEBSITE', 'edit');
  const [f, setF] = useState({
    listed: !!o.listedForSale, priceUsd: o.listingPriceUsd ? String(Number(o.listingPriceUsd)) : '', note: o.listingNote ?? '',
    verdict: o.expertVerdict ?? '', expertNote: o.expertNote ?? '',
  });
  if (!actor.can('WEBSITE', 'view')) return null;
  const sold = o.saleStatus !== 'NONE';
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><Store className="h-4 w-4" />العرض في سوق الموقع</CardTitle>
        {o.listedForSale ? <Badge tone={sold ? 'gray' : 'green'}>{sold ? 'مباعة — ما تظهرش في الموقع' : 'معروضة في الموقع'}</Badge> : <Badge tone="gray">غير معروضة</Badge>}
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2">
        <div className="md:col-span-2"><Checkbox checked={f.listed} disabled={!canEdit || (sold && !f.listed)} onChange={(v) => setF({ ...f, listed: v })} label="اعرض السيارة في صفحة «سوق السيارات» في الموقع" /></div>
        <Field label="السعر لين طرابلس ($)" required={f.listed}><Input dir="ltr" inputMode="decimal" className="num" value={f.priceUsd} disabled={!canEdit} onChange={(e) => setF({ ...f, priceUsd: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
        <Field label="رأي الخبير"><Select value={f.verdict} disabled={!canEdit} placeholder="بدون" options={VERDICTS} onChange={(e) => setF({ ...f, verdict: e.target.value })} /></Field>
        <Field label="سبب رأي الخبير (يظهر للزبون)" className="md:col-span-2"><Input value={f.expertNote} maxLength={500} disabled={!canEdit} onChange={(e) => setF({ ...f, expertNote: e.target.value })} placeholder="مثلاً: مطلوبة وصيانتها سهلة" /></Field>
        <Field label="ملاحظة للزبون (اختياري)" className="md:col-span-2"><Textarea rows={2} maxLength={500} value={f.note} disabled={!canEdit} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <p className="text-xs text-muted-foreground md:col-span-2">الموقع يعرض الصور المسموح بيها للعميل فقط، والموديل والسنة والضرر وتاريخ الوصول المتوقع. ما يظهرش رقم الشاصي ولا أي تكلفة. <Link className="underline" href="/market" target="_blank">فتح السوق</Link></p>
        {canEdit && <div className="md:col-span-2"><Button loading={pending} onClick={async () => {
          const r = await submit('PUT', `/api/website/listings/${o.id}`, { listed: f.listed, priceUsd: f.priceUsd || null, note: f.note || null, verdict: f.verdict || null, expertNote: f.expertNote || null, version: o.version }, { success: 'تم الحفظ' });
          if (r) onDone();
        }}>حفظ العرض</Button></div>}
      </CardContent>
    </Card>
  );
}
