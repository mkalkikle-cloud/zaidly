'use client';
import { useEffect, useState } from 'react';
import { Button } from '../components/button';
import { Field, Input, Select, Textarea } from '../components/input';
import { DateInput } from '../components/date-input';
import { MoneyWithCurrency, type Cur } from '../components/money';
import { useActor } from '../lib/actor-context';
import { useLookups, opts } from '../lib/lookups';
import { useDraft, useSubmit } from '../lib/hooks';
import { todayTripoli } from '@/domain/dates';

export interface ContainerFormValue {
  id?: string; version?: number; containerNo: string; bookingNo: string; shippingLineSupplierId: string; portOfLoadingId: string; portOfArrivalId: string;
  etd: string | null; eta: string | null; statusId: string; totalShippingCost: string; currency: Cur; exchangeRate: string; costBusinessDate: string | null;
  allocationMethod: 'EQUAL' | 'BY_VALUE' | 'MANUAL'; notes: string;
}

export function ContainerForm({ initial, onSaved, cars }: { initial?: Partial<ContainerFormValue>; onSaved: (r: unknown) => void; cars?: Array<{ id: string; orderNo: string; share: string }> }) {
  const actor = useActor();
  const lk = useLookups();
  const { submit, pending, fieldErrors } = useSubmit<{ warning?: string | null; revertedManual?: boolean }>();
  const canCost = actor.field('cost.view') || actor.field('supplier_price.view');
  const [f, setF, clear] = useDraft<ContainerFormValue>(initial?.id ? null : 'container-new', {
    containerNo: '', bookingNo: '', shippingLineSupplierId: '', portOfLoadingId: '', portOfArrivalId: '', etd: null, eta: null, statusId: '', totalShippingCost: '', currency: 'USD',
    exchangeRate: '', costBusinessDate: todayTripoli(), allocationMethod: 'EQUAL', notes: '', ...initial,
  });
  const [manual, setManual] = useState<Record<string, string>>(Object.fromEntries((cars ?? []).map((c) => [c.id, c.share])));
  useEffect(() => {
    if (lk && !f.statusId) setF({ statusId: lk.containerStatuses[0]?.id ?? '' });
    if (lk && !f.exchangeRate) setF({ exchangeRate: lk.todayRate });
  }, [lk, f.statusId, f.exchangeRate, setF]);
  if (!lk) return <p className="p-4 text-sm">جارٍ التحميل…</p>;
  const lines = lk.suppliers.filter((s) => s.supplierType === 'SHIPPING_LINE');
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault();
      const body = { ...f, manualShares: f.allocationMethod === 'MANUAL' ? manual : undefined, shippingLineSupplierId: f.shippingLineSupplierId || null, portOfLoadingId: f.portOfLoadingId || null, portOfArrivalId: f.portOfArrivalId || null, totalShippingCost: f.totalShippingCost || '0', exchangeRate: f.exchangeRate || null };
      const r = f.id ? await submit('PUT', `/api/containers/${f.id}`, body, { success: 'تم حفظ الحاوية' }) : await submit('POST', '/api/containers', body, { success: 'تم إنشاء الحاوية' });
      if (r) {
        if (r.warning) alert(r.warning);
        if (r.revertedManual) alert('تغيرت سيارات الحاوية فتم الرجوع إلى التوزيع بالتساوي.');
        if (!f.id) clear();
        onSaved(r);
      }
    }}>
      <Field label="رقم الحاوية" required error={fieldErrors.containerNo} hint="مثال: MSKU1234567"><Input dir="ltr" className="num uppercase" value={f.containerNo} onChange={(e) => setF({ containerNo: e.target.value.toUpperCase() })} /></Field>
      <Field label="رقم الحجز (Booking)"><Input dir="ltr" value={f.bookingNo} onChange={(e) => setF({ bookingNo: e.target.value })} /></Field>
      <Field label="خط الملاحة"><Select placeholder="اختر" value={f.shippingLineSupplierId} onChange={(e) => setF({ shippingLineSupplierId: e.target.value })} options={opts(lines)} /></Field>
      <Field label="حالة الشحنة" required><Select value={f.statusId} onChange={(e) => setF({ statusId: e.target.value })} options={opts(lk.containerStatuses)} disabled={!!f.id} /></Field>
      <Field label="ميناء التحميل"><Select placeholder="اختر" value={f.portOfLoadingId} onChange={(e) => setF({ portOfLoadingId: e.target.value })} options={opts(lk.portsLoading)} /></Field>
      <Field label="ميناء الوصول"><Select placeholder="اختر" value={f.portOfArrivalId} onChange={(e) => setF({ portOfArrivalId: e.target.value })} options={opts(lk.portsArrival)} /></Field>
      <Field label="تاريخ المغادرة ETD"><DateInput value={f.etd} onChange={(d) => setF({ etd: d })} /></Field>
      <Field label="تاريخ الوصول المتوقع ETA"><DateInput value={f.eta} onChange={(d) => setF({ eta: d })} /></Field>
      {canCost && (
        <>
          <Field label="تكلفة الشحن الكلية" className="sm:col-span-2" error={fieldErrors.totalShippingCost}>
            <MoneyWithCurrency amount={f.totalShippingCost} currency={f.currency} rate={f.exchangeRate} canEditRate={actor.field('rate.edit')} onChange={(p) => setF({ ...(p.amount !== undefined ? { totalShippingCost: p.amount } : {}), ...(p.currency ? { currency: p.currency } : {}), ...(p.rate !== undefined ? { exchangeRate: p.rate } : {}) })} />
          </Field>
          <Field label="تاريخ تسجيل التكلفة"><DateInput value={f.costBusinessDate} onChange={(d) => setF({ costBusinessDate: d })} /></Field>
          <Field label="طريقة توزيع الشحن على السيارات"><Select value={f.allocationMethod} onChange={(e) => setF({ allocationMethod: e.target.value as ContainerFormValue['allocationMethod'] })}
            options={[{ value: 'EQUAL', label: 'بالتساوي (افتراضي)' }, { value: 'BY_VALUE', label: 'حسب قيمة السيارة (N)' }, ...(f.id && cars?.length ? [{ value: 'MANUAL', label: 'يدوي لكل سيارة' }] : [])]} /></Field>
          {f.allocationMethod === 'MANUAL' && cars && (
            <div className="space-y-2 rounded border p-3 sm:col-span-2">
              <p className="text-sm font-semibold">الحصص اليدوية بالدولار (يجب أن يساوي المجموع التكلفة الكلية)</p>
              {cars.map((c) => (
                <div key={c.id} className="flex items-center gap-2"><span className="num w-36 text-sm">{c.orderNo}</span><Input dir="ltr" className="num w-36" value={manual[c.id] ?? ''} onChange={(e) => setManual({ ...manual, [c.id]: e.target.value })} /></div>
              ))}
              <p className="num text-xs">المجموع: {Object.values(manual).reduce((s, v) => s + Number(v || 0), 0).toFixed(2)}</p>
            </div>
          )}
        </>
      )}
      <Field label="ملاحظات" className="sm:col-span-2"><Textarea value={f.notes} onChange={(e) => setF({ notes: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Button type="submit" loading={pending}>حفظ</Button></div>
    </form>
  );
}
