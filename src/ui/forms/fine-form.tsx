'use client';
import { useEffect, useState } from 'react';
import { Button } from '../components/button';
import { Field, Input, Select } from '../components/input';
import { DateInput } from '../components/date-input';
import { MoneyWithCurrency, type Cur } from '../components/money';
import { useActor } from '../lib/actor-context';
import { useLookups, opts } from '../lib/lookups';
import { useSubmit } from '../lib/hooks';
import { todayTripoli } from '@/domain/dates';
import { toast } from 'sonner';
import { shrinkImage } from '../lib/shrink-image';

export function FineForm({ orderId, containerId, hasCustomer, onSaved }: { orderId?: string | null; containerId?: string | null; hasCustomer: boolean; onSaved: () => void }) {
  const actor = useActor();
  const lk = useLookups();
  const { submit, pending, fieldErrors } = useSubmit();
  const canCompany = actor.field('cost.view');
  const canCustomer = actor.field('balance.view') && !!orderId && hasCustomer;
  const [f, setF] = useState({ fineTypeId: '', businessDate: todayTripoli() as string | null, amount: '', currency: 'USD' as Cur, exchangeRate: '', chargedTo: canCustomer && !canCompany ? 'CUSTOMER' : 'COMPANY', settlement: 'PAYABLE', supplierId: '', cashAccountId: '', note: '', attachmentId: null as string | null });
  useEffect(() => { if (lk && !f.exchangeRate) setF((x) => ({ ...x, exchangeRate: lk.todayRate })); }, [lk, f.exchangeRate]);
  if (!lk) return null;
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault();
      if (await submit('POST', '/api/fines', { ...f, orderId: orderId ?? null, containerId: containerId ?? null, supplierId: f.supplierId || null, cashAccountId: f.cashAccountId || null, exchangeRate: f.exchangeRate || null, note: f.note || null }, { success: 'تم تسجيل الغرامة' })) onSaved();
    }}>
      <Field label="نوع الغرامة" required error={fieldErrors.fineTypeId}><Select placeholder="اختر" value={f.fineTypeId} onChange={(e) => setF({ ...f, fineTypeId: e.target.value })} options={opts(lk.fineTypes)} /></Field>
      <Field label="التاريخ"><DateInput value={f.businessDate} onChange={(d) => setF({ ...f, businessDate: d })} /></Field>
      <Field label="تُحمّل على"><Select value={f.chargedTo} onChange={(e) => setF({ ...f, chargedTo: e.target.value })} options={[...(canCompany ? [{ value: 'COMPANY', label: 'الشركة (تُضاف لتكلفة السيارة)' }] : []), ...(canCustomer ? [{ value: 'CUSTOMER', label: 'العميل (تُضاف لرصيده)' }] : [])]} /></Field>
      <Field label="المبلغ" className="sm:col-span-2"><MoneyWithCurrency amount={f.amount} currency={f.currency} rate={f.exchangeRate} canEditRate={actor.field('rate.edit')} onChange={(p) => setF({ ...f, ...(p.amount !== undefined ? { amount: p.amount } : {}), ...(p.currency ? { currency: p.currency } : {}), ...(p.rate !== undefined ? { exchangeRate: p.rate } : {}) })} /></Field>
      {f.chargedTo === 'COMPANY' && <>
        <Field label="السداد"><Select value={f.settlement} onChange={(e) => setF({ ...f, settlement: e.target.value })} options={[{ value: 'PAYABLE', label: 'دين على مورد/جهة' }, { value: 'CASH', label: 'مدفوعة من خزينة' }]} /></Field>
        {f.settlement === 'PAYABLE' ? <Field label="الجهة"><Select placeholder="اختر" value={f.supplierId} onChange={(e) => setF({ ...f, supplierId: e.target.value })} options={opts(lk.suppliers)} /></Field>
          : <Field label="الخزينة"><Select placeholder="اختر" value={f.cashAccountId} onChange={(e) => setF({ ...f, cashAccountId: e.target.value })} options={lk.cashAccounts.map((c) => ({ value: c.id, label: `${c.nameAr} (${c.currency})` }))} /></Field>}
      </>}
      <Field label="ملاحظة"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      <Field label="مرفق (صورة/PDF)">
        <input type="file" accept="image/*,application/pdf" onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const fd = new FormData();
          fd.append('file', await shrinkImage(file));
          const res = await fetch('/api/files/upload', { method: 'POST', body: fd });
          const j = await res.json();
          if (!res.ok) toast.error(j.error?.message ?? 'فشل الرفع'); else setF((x) => ({ ...x, attachmentId: j.data.id }));
        }} />
      </Field>
      <div className="sm:col-span-2"><Button type="submit" loading={pending} disabled={!f.fineTypeId || !f.amount}>حفظ</Button></div>
    </form>
  );
}
