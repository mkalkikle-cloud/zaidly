'use client';
import { useEffect, useMemo } from 'react';
import { Button } from '../components/button';
import { Field, Input, Select, Textarea } from '../components/input';
import { DateInput } from '../components/date-input';
import { MoneyInput, CurrencySelect, type Cur } from '../components/money';
import { SearchSelect } from '../components/search-select';
import { useActor } from '../lib/actor-context';
import { useLookups, opts } from '../lib/lookups';
import { useDraft, useSubmit } from '../lib/hooks';
import { todayTripoli } from '@/domain/dates';
import { checkVin } from '@/domain/order-calc';

export interface OrderFormValue {
  id?: string; version?: number; purchaseDate: string | null; auctionId: string; lotNo: string; vin: string; modelYear: string; makeId: string; modelId: string; modelText: string;
  damageTypeId: string; yardLocation: string; containerId: string | null; containerLabel?: string | null; customerId: string | null; customerLabel?: string | null; portOfArrivalId: string;
  dealCurrency: Cur; salePrice: string; salesEmployeeId: string; internalNotes: string;
  costs: { k: string; l: string; m: string; s: string; t: string; u: string };
}

export function OrderForm({ initial, onSaved }: { initial?: Partial<OrderFormValue>; onSaved: (r: { order: { id: string }; warning?: string | null }) => void }) {
  const actor = useActor();
  const lk = useLookups();
  const isNew = !initial?.id;
  const { submit, pending, fieldErrors } = useSubmit<{ order: { id: string }; warning?: string | null }>();
  const [f, setF, clear] = useDraft<OrderFormValue>(isNew ? 'order-new' : null, {
    purchaseDate: todayTripoli(), auctionId: '', lotNo: '', vin: '', modelYear: String(new Date().getFullYear() - 3), makeId: '', modelId: '', modelText: '', damageTypeId: '', yardLocation: '',
    containerId: null, customerId: null, portOfArrivalId: '', dealCurrency: 'USD', salePrice: '', salesEmployeeId: '', internalNotes: '',
    costs: { k: '', l: '', m: '', s: '', t: '', u: '' }, ...initial,
  });
  useEffect(() => { if (lk && !f.auctionId && lk.auctions[0]) setF({ auctionId: lk.auctions[0].id }); }, [lk, f.auctionId, setF]);
  const vinCheck = useMemo(() => (f.vin.length >= 17 ? checkVin(f.vin) : null), [f.vin]);
  if (!lk) return <p className="p-4 text-sm">جارٍ التحميل…</p>;
  const models = lk.models.filter((m) => m.parentId === f.makeId);
  const canCost = actor.field('cost.view');
  const canPrice = actor.field('balance.view');
  const setCost = (k: keyof OrderFormValue['costs'], v: string) => setF({ costs: { ...f.costs, [k]: v } });
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const body = {
        purchaseDate: f.purchaseDate, auctionId: f.auctionId, lotNo: f.lotNo, vin: f.vin, modelYear: Number(f.modelYear), makeId: f.makeId || null, modelId: f.modelId || null,
        modelText: f.modelText || (models.find((m) => m.id === f.modelId)?.labelAr ?? null), damageTypeId: f.damageTypeId || null, yardLocation: f.yardLocation || null,
        containerId: f.containerId, customerId: f.customerId, portOfArrivalId: f.portOfArrivalId || null, dealCurrency: f.dealCurrency, salePrice: canPrice ? f.salePrice || '0' : undefined,
        salesEmployeeId: f.salesEmployeeId || null, internalNotes: f.internalNotes || null, version: f.version, costs: isNew && canCost ? f.costs : undefined,
      };
      const r = isNew ? await submit('POST', '/api/orders', body, { success: 'تم إنشاء الطلبية' }) : await submit('PUT', `/api/orders/${f.id}`, body, { success: 'تم حفظ التعديلات' });
      if (r) {
        if (isNew) clear();
        onSaved(r);
      }
    }}>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="تاريخ الشراء" required error={fieldErrors.purchaseDate}><DateInput value={f.purchaseDate} onChange={(d) => setF({ purchaseDate: d })} /></Field>
        <Field label="المزاد" required><Select value={f.auctionId} onChange={(e) => setF({ auctionId: e.target.value })} options={opts(lk.auctions)} /></Field>
        <Field label="رقم اللوت" required error={fieldErrors.lotNo}><Input dir="ltr" className="num" value={f.lotNo} onChange={(e) => setF({ lotNo: e.target.value })} /></Field>
        <Field label="رقم الشاصي VIN" required error={fieldErrors.vin ?? vinCheck?.error} hint={vinCheck?.warning}>
          <Input dir="ltr" className="num uppercase" maxLength={17} value={f.vin} onChange={(e) => setF({ vin: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} invalid={!!vinCheck?.error} />
        </Field>
        <Field label="السنة" required><Input dir="ltr" className="num" type="number" value={f.modelYear} onChange={(e) => setF({ modelYear: e.target.value })} /></Field>
        <Field label="الماركة"><Select placeholder="اختر" value={f.makeId} onChange={(e) => setF({ makeId: e.target.value, modelId: '' })} options={opts(lk.makes)} /></Field>
        <Field label="الموديل">{models.length ? <Select placeholder="اختر أو اكتب" value={f.modelId} onChange={(e) => setF({ modelId: e.target.value, modelText: models.find((m) => m.id === e.target.value)?.labelAr ?? '' })} options={opts(models)} />
          : <Input value={f.modelText} onChange={(e) => setF({ modelText: e.target.value })} />}</Field>
        <Field label="نوع الضرر"><Select placeholder="اختر" value={f.damageTypeId} onChange={(e) => setF({ damageTypeId: e.target.value })} options={opts(lk.damageTypes)} /></Field>
        <Field label="الساحة / الولاية" className="sm:col-span-2"><Input value={f.yardLocation} onChange={(e) => setF({ yardLocation: e.target.value })} /></Field>
        <Field label="الحاوية"><SearchSelect url={(q) => `/api/search/containers?q=${encodeURIComponent(q)}`} value={f.containerId} valueLabel={f.containerLabel} onChange={(id, o) => setF({ containerId: id, containerLabel: o?.label ?? null })} placeholder="ابحث برقم الحاوية" /></Field>
        <Field label="ميناء الوصول"><Select placeholder="من الحاوية" value={f.portOfArrivalId} onChange={(e) => setF({ portOfArrivalId: e.target.value })} options={opts(lk.portsArrival)} /></Field>
      </section>
      <section className="grid gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="العميل" className="sm:col-span-2" hint="اتركه فارغاً لسيارة مخزون"><SearchSelect url={(q) => `/api/search/customers?q=${encodeURIComponent(q)}`} value={f.customerId} valueLabel={f.customerLabel} onChange={(id, o) => setF({ customerId: id, customerLabel: o?.label ?? null })} placeholder="ابحث بالاسم أو الهاتف" /></Field>
        <Field label="عملة الصفقة"><CurrencySelect value={f.dealCurrency} onChange={(c) => setF({ dealCurrency: c })} /></Field>
        {canPrice && <Field label="سعر البيع" error={fieldErrors.salePrice}><MoneyInput value={f.salePrice} onChange={(v) => setF({ salePrice: v })} /></Field>}
        <Field label="موظف المبيعات"><Select placeholder="—" value={f.salesEmployeeId} onChange={(e) => setF({ salesEmployeeId: e.target.value })} options={opts(lk.employees)} /></Field>
      </section>
      {isNew && canCost && (
        <section className="rounded-md border p-3">
          <p className="mb-2 text-sm font-bold">التكاليف بالدولار (يمكن إضافة بنود بعملات وموردين مختلفين لاحقاً من صفحة السيارة)</p>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Field label="K سعر المزايدة $"><MoneyInput value={f.costs.k} onChange={(v) => setCost('k', v)} /></Field>
            <Field label="L رسوم المزاد $"><MoneyInput value={f.costs.l} onChange={(v) => setCost('l', v)} /></Field>
            <Field label="M سحب داخلي أمريكا $"><MoneyInput value={f.costs.m} onChange={(v) => setCost('m', v)} /></Field>
            <Field label="S ميناء وتخليص $"><MoneyInput value={f.costs.s} onChange={(v) => setCost('s', v)} /></Field>
            <Field label="T نقل محلي $"><MoneyInput value={f.costs.t} onChange={(v) => setCost('t', v)} /></Field>
            <Field label="U إصلاح / صيانة $"><MoneyInput value={f.costs.u} onChange={(v) => setCost('u', v)} /></Field>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">K و L تُسجل ديناً على المزاد. باقي البنود تُسجل على «موردون متفرقون» ويمكن تعديل المورد أو الدفع من خزينة من صفحة السيارة.</p>
        </section>
      )}
      <Field label="ملاحظات داخلية (لا تظهر للعميل)"><Textarea value={f.internalNotes} onChange={(e) => setF({ internalNotes: e.target.value })} /></Field>
      <Button type="submit" loading={pending} disabled={!!vinCheck?.error}>حفظ</Button>
    </form>
  );
}
