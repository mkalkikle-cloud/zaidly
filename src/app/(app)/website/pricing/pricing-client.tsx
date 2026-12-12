'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from '@/ui/components/card';
import { Field, Input, Select } from '@/ui/components/input';
import { DateInput } from '@/ui/components/date-input';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { pricingError, statesOf, type WebsitePricing, type Yard } from '@/domain/quote';

const CSV_HEADER = 'state,stateName,yard,warehouse,towUsd';

function toCsv(p: WebsitePricing): string {
  const q = (s: string) => (/[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [CSV_HEADER, ...p.yards.map((y) => [y.state, q(y.stateName), q(y.name), y.warehouse, y.towUsd ?? ''].join(','))].join('\n');
}

/** Parse "state,stateName,yard,warehouse,towUsd" (comma or tab separated, optional header). Empty towUsd = price pending. */
function parseCsv(text: string): Yard[] {
  const rows: string[][] = [];
  for (const line of text.replace(/^﻿/, '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const sep = line.includes('\t') ? '\t' : ',';
    const out: string[] = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (inQ) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') inQ = false; else cur += ch; }
      else if (ch === '"') inQ = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    rows.push(out.map((c) => c.trim()));
  }
  if (rows[0]?.[0]?.toLowerCase() === 'state') rows.shift();
  return rows.map((r, i) => {
    if (r.length < 5) throw new Error(`السطر ${i + 1}: لازم 5 أعمدة (الولاية، اسم الولاية، الساحة، المستودع، سعر السحب).`);
    const tow = r[4]!.replace(/[$,\s]/g, '');
    return { state: r[0]!.toUpperCase(), stateName: r[1]!, name: r[2]!, warehouse: r[3]!, towUsd: tow === '' || /^waiting$/i.test(tow) ? null : tow };
  });
}

export function PricingClient({ data }: { data: { pricing: WebsitePricing; version: number | null } }) {
  const actor = useActor();
  const router = useRouter();
  const canEdit = actor.can('WEBSITE', 'edit');
  const { submit, pending } = useSubmit<{ version: number }>();
  const [p, setP] = useState<WebsitePricing>(data.pricing);
  const [state, setState] = useState('');
  const [q, setQ] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const states = useMemo(() => statesOf(p), [p]);
  const err = pricingError(p);
  const shown = p.yards.map((y, i) => ({ y, i })).filter(({ y }) => (!state || y.state === state) && (!q || y.name.toLowerCase().includes(q.toLowerCase())));
  const setYard = (i: number, patch: Partial<Yard>) => setP({ ...p, yards: p.yards.map((y, j) => (j === i ? { ...y, ...patch } : y)) });
  const whOptions = p.warehouses.map((w) => ({ value: w.code, label: w.nameAr }));
  const pendingCount = p.yards.filter((y) => y.towUsd === null).length;
  return (
    <div className="space-y-4">
      <PageHeader title="أسعار حاسبة الموقع" description={`${p.yards.length} ساحة Copart · ${pendingCount} ساحة سعرها «قريب» · ${p.warehouses.length} مستودعات شحن لين الخمس`}
        actions={<>
          <Button variant="outline" onClick={() => { const b = new Blob(['﻿' + toCsv(p)], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `yards-${p.listDate}.csv`; a.click(); }}><Download className="h-4 w-4" />تنزيل الساحات CSV</Button>
          {canEdit && <Button variant="outline" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />استبدال الساحات من CSV</Button>}
          {canEdit && <Button loading={pending} disabled={!!err} onClick={async () => { const r = await submit('PUT', '/api/website/pricing', { pricing: p, version: data.version }, { success: 'تم حفظ الأسعار — الحاسبة في الموقع تتحدث فوراً' }); if (r) router.refresh(); }}>حفظ الأسعار</Button>}
        </>} />
      <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try {
          const yards = parseCsv(await f.text());
          if (!confirm(`استبدال قائمة الساحات بـ ${yards.length} ساحة من الملف؟ (التغيير ما يتحفظ إلا لما تضغط «حفظ الأسعار»)`)) return;
          setP({ ...p, yards });
          toast.success('تم تحميل الملف — راجع ثم احفظ');
        } catch (x) { toast.error(x instanceof Error ? x.message : 'ملف غير صالح'); }
      }} />
      {err && <p role="alert" className="rounded bg-red-50 p-2 text-sm font-semibold text-red-700">{err}</p>}

      <Card>
        <CardHeader><CardTitle>الإعدادات العامة</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-4">
          <Field label="خدمة زايدلي لكل سيارة ($)"><Input dir="ltr" className="num" disabled={!canEdit} value={p.serviceFeeUsd} onChange={(e) => setP({ ...p, serviceFeeUsd: e.target.value })} /></Field>
          <Field label="معامل عمولة الحوالة" hint="يتضرب في كل المبالغ ما عدا خدمة زايدلي (1.020 = 2%)"><Input dir="ltr" className="num" disabled={!canEdit} value={p.transferFactor} onChange={(e) => setP({ ...p, transferFactor: e.target.value })} /></Field>
          <Field label="إضافة على كل سيارة ($)" hint="تنضاف لسعر الشحن اللي يشوفه الزبون"><Input dir="ltr" className="num" disabled={!canEdit} value={p.extraPerCarUsd} onChange={(e) => setP({ ...p, extraPerCarUsd: e.target.value })} /></Field>
          <Field label="تاريخ قائمة الأسعار"><DateInput value={p.listDate} disabled={!canEdit} onChange={(v) => setP({ ...p, listDate: v ?? p.listDate })} /></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>الشحن لين الخمس (نصيب السيارة من حاوية 40 قدم)</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b bg-muted text-right"><th scope="col" className="p-3">المستودع</th><th scope="col" className="p-3">الرمز</th><th scope="col" className="p-3">ثلاثي $/سيارة</th><th scope="col" className="p-3">رباعي $/سيارة</th><th scope="col" className="p-3">الساحات</th></tr></thead>
            <tbody>
              {p.warehouses.map((w, i) => (
                <tr key={w.code} className="border-b last:border-0">
                  <th scope="row" className="p-2"><Input aria-label="اسم المستودع" disabled={!canEdit} value={w.nameAr} onChange={(e) => setP({ ...p, warehouses: p.warehouses.map((x, j) => (j === i ? { ...x, nameAr: e.target.value } : x)) })} /></th>
                  <td className="num p-3">{w.code}</td>
                  <td className="p-2"><Input aria-label={`ثلاثي ${w.nameAr}`} dir="ltr" className="num w-28" disabled={!canEdit} value={w.threeCarUsd} onChange={(e) => setP({ ...p, warehouses: p.warehouses.map((x, j) => (j === i ? { ...x, threeCarUsd: e.target.value } : x)) })} /></td>
                  <td className="p-2"><Input aria-label={`رباعي ${w.nameAr}`} dir="ltr" className="num w-28" disabled={!canEdit} value={w.fourCarUsd} onChange={(e) => setP({ ...p, warehouses: p.warehouses.map((x, j) => (j === i ? { ...x, fourCarUsd: e.target.value } : x)) })} /></td>
                  <td className="num p-3">{p.yards.filter((y) => y.warehouse === w.code).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>ساحات Copart وأسعار السحب (شاملة +45$)</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Select className="w-56" value={state} placeholder="كل الولايات" options={states.map((s) => ({ value: s.code, label: `${s.name} (${s.code}) — ${s.yards.length}` }))} onChange={(e) => setState(e.target.value)} />
            <Input className="w-48" placeholder="بحث باسم الساحة" value={q} onChange={(e) => setQ(e.target.value)} />
            {canEdit && <Button variant="outline" onClick={() => { const base = p.yards.find((y) => y.state === state) ?? p.yards[0]!; setP({ ...p, yards: [{ state: base.state, stateName: base.stateName, name: 'ساحة جديدة', warehouse: base.warehouse, towUsd: null }, ...p.yards] }); setQ('ساحة جديدة'); }}><Plus className="h-4 w-4" />ساحة</Button>}
          </div>
        </CardHeader>
        <CardContent className="max-h-[60vh] overflow-auto p-0">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="sticky top-0 bg-muted"><tr className="text-right"><th scope="col" className="p-3">الولاية</th><th scope="col" className="p-3">الساحة</th><th scope="col" className="p-3">المستودع</th><th scope="col" className="p-3">السحب $ (فاضي = السعر قريب)</th><th scope="col" className="p-3"><span className="sr-only">حذف</span></th></tr></thead>
            <tbody>
              {shown.map(({ y, i }) => (
                <tr key={i} className="border-b">
                  <td className="num p-3">{y.stateName} ({y.state})</td>
                  <th scope="row" className="p-2"><Input aria-label="اسم الساحة" dir="ltr" disabled={!canEdit} value={y.name} onChange={(e) => setYard(i, { name: e.target.value })} /></th>
                  <td className="p-2"><Select aria-label="المستودع" disabled={!canEdit} value={y.warehouse} options={whOptions} onChange={(e) => setYard(i, { warehouse: e.target.value })} /></td>
                  <td className="p-2"><Input aria-label={`سعر السحب ${y.name}`} dir="ltr" className="num w-28" disabled={!canEdit} value={y.towUsd ?? ''} placeholder="قريب" onChange={(e) => setYard(i, { towUsd: e.target.value.trim() === '' ? null : e.target.value.replace(/[^\d.]/g, '') })} /></td>
                  <td className="p-2">{canEdit && <Button size="icon" variant="ghost" aria-label={`حذف ${y.name}`} onClick={() => setP({ ...p, yards: p.yards.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">رسوم المزادات (Copart وIAAI) ثابتة في المنظومة حسب جداولهم، والحساب دائماً على مزايدة مباشرة ودفع غير مضمون لكوبارت. سعر الصرف من الإعدادات ← أسعار الصرف. ملف CSV: الأعمدة {CSV_HEADER}.</p>
    </div>
  );
}
