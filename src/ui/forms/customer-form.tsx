'use client';
import { Button } from '../components/button';
import { Field, Input, Select, Textarea } from '../components/input';
import { useLookups, opts } from '../lib/lookups';
import { useDraft, useSubmit } from '../lib/hooks';

export interface CustomerFormValue { id?: string; version?: number; name: string; phone1: string; phone2: string; nationalId: string; cityId: string; address: string; notes: string }

export function CustomerForm({ initial, onSaved }: { initial?: Partial<CustomerFormValue>; onSaved: (r: { customer: { id: string }; duplicates: Array<{ name: string; customerCode: string }> }) => void }) {
  const lk = useLookups();
  const { submit, pending, fieldErrors } = useSubmit<{ customer: { id: string }; duplicates: Array<{ name: string; customerCode: string }> }>();
  const [f, setF, clear] = useDraft<CustomerFormValue>(initial?.id ? null : 'customer-new', { name: '', phone1: '', phone2: '', nationalId: '', cityId: '', address: '', notes: '', ...initial });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault();
      const body = { ...f, phone1: f.phone1 || null, phone2: f.phone2 || null, nationalId: f.nationalId || null, cityId: f.cityId || null, address: f.address || null, notes: f.notes || null };
      const r = f.id ? await submit('PUT', `/api/customers/${f.id}`, body, { success: 'تم الحفظ' }) : await submit('POST', '/api/customers', body, { success: 'تمت إضافة العميل' });
      if (r) {
        if (r.duplicates.length) alert(`تنبيه: رقم الهاتف مسجل أيضاً لـ: ${r.duplicates.map((d) => `${d.name} (${d.customerCode})`).join('، ')}. يمكن دمج العملاء المكررين من صفحة العميل.`);
        if (!f.id) clear();
        onSaved(r);
      }
    }}>
      <Field label="الاسم" required error={fieldErrors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ name: e.target.value })} /></Field>
      <Field label="الهاتف" hint="مثال: 0912345678" error={fieldErrors.phone1}><Input dir="ltr" inputMode="tel" value={f.phone1} onChange={(e) => setF({ phone1: e.target.value })} /></Field>
      <Field label="هاتف ثانٍ"><Input dir="ltr" inputMode="tel" value={f.phone2} onChange={(e) => setF({ phone2: e.target.value })} /></Field>
      <Field label="المدينة"><Select placeholder="اختر" value={f.cityId} onChange={(e) => setF({ cityId: e.target.value })} options={opts(lk?.cities ?? [])} /></Field>
      <Field label="الرقم الوطني / جواز السفر (اختياري)"><Input dir="ltr" value={f.nationalId} onChange={(e) => setF({ nationalId: e.target.value })} /></Field>
      <Field label="العنوان" className="sm:col-span-2"><Input value={f.address} onChange={(e) => setF({ address: e.target.value })} /></Field>
      <Field label="ملاحظات" className="sm:col-span-2"><Textarea value={f.notes} onChange={(e) => setF({ notes: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Button type="submit" loading={pending}>حفظ</Button></div>
    </form>
  );
}
