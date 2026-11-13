'use client';
import { useEffect } from 'react';
import { Button } from '../components/button';
import { Field, Input, Select } from '../components/input';
import { DateInput } from '../components/date-input';
import { MoneyWithCurrency, type Cur } from '../components/money';
import { SearchSelect } from '../components/search-select';
import { useActor } from '../lib/actor-context';
import { useLookups, opts } from '../lib/lookups';
import { useDraft, useSubmit } from '../lib/hooks';
import { todayTripoli } from '@/domain/dates';

export interface PaymentFormValue { kind: 'RECEIPT' | 'REFUND'; customerId: string | null; customerLabel?: string | null; orderId: string | null; orderLabel?: string | null; businessDate: string | null; amount: string; currency: Cur; exchangeRate: string; paymentMethodId: string; cashAccountId: string; notes: string }

export function PaymentForm({ initial, lockCustomer, lockOrder, onSaved, draftKey }: { initial?: Partial<PaymentFormValue>; lockCustomer?: boolean; lockOrder?: boolean; onSaved: (p: { id: string; receiptNo: string }) => void; draftKey: string }) {
  const actor = useActor();
  const lk = useLookups();
  const { submit, pending, fieldErrors } = useSubmit<{ id: string; receiptNo: string }>();
  const [f, setF, clear] = useDraft<PaymentFormValue>(draftKey, { kind: 'RECEIPT', customerId: null, orderId: null, businessDate: todayTripoli(), amount: '', currency: 'USD', exchangeRate: '', paymentMethodId: '', cashAccountId: '', notes: '', ...initial });
  useEffect(() => { if (lk && !f.exchangeRate) setF({ exchangeRate: lk.todayRate }); }, [lk, f.exchangeRate, setF]);
  useEffect(() => {
    if (!lk) return;
    const box = lk.cashAccounts.find((c) => c.id === f.cashAccountId);
    if (!box || box.currency !== f.currency) setF({ cashAccountId: lk.cashAccounts.find((c) => c.currency === f.currency)?.id ?? '' });
  }, [lk, f.currency, f.cashAccountId, setF]);
  if (!lk) return null;
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault();
      const r = await submit('POST', '/api/payments', { ...f, orderId: f.orderId || null, paymentMethodId: f.paymentMethodId || null, exchangeRate: f.exchangeRate || null, notes: f.notes || null }, { success: f.kind === 'REFUND' ? 'تم تسجيل الردّ' : 'تم تسجيل الدفعة' });
      if (r) { clear(); onSaved(r); }
    }}>
      <Field label="النوع"><Select value={f.kind} onChange={(e) => setF({ kind: e.target.value as PaymentFormValue['kind'] })} options={[{ value: 'RECEIPT', label: 'قبض دفعة من العميل' }, { value: 'REFUND', label: 'ردّ مبلغ للعميل' }]} /></Field>
      <Field label="التاريخ" error={fieldErrors.businessDate}><DateInput value={f.businessDate} onChange={(d) => setF({ businessDate: d })} /></Field>
      <Field label="العميل" required><SearchSelect disabled={lockCustomer} url={(q) => `/api/search/customers?q=${encodeURIComponent(q)}`} value={f.customerId} valueLabel={f.customerLabel} onChange={(id, o) => setF({ customerId: id, customerLabel: o?.label, orderId: null, orderLabel: null })} /></Field>
      <Field label="الطلبية / السيارة" hint="اتركها فارغة لدفعة مقدمة غير مخصصة"><SearchSelect disabled={lockOrder || !f.customerId} url={(q) => `/api/search/orders?q=${encodeURIComponent(q)}&customerId=${f.customerId ?? ''}`} value={f.orderId} valueLabel={f.orderLabel} onChange={(id, o) => setF({ orderId: id, orderLabel: o?.label })} /></Field>
      <Field label="المبلغ" className="sm:col-span-2" error={fieldErrors.amount}><MoneyWithCurrency amount={f.amount} currency={f.currency} rate={f.exchangeRate} canEditRate={actor.field('rate.edit')} onChange={(p) => setF({ ...(p.amount !== undefined ? { amount: p.amount } : {}), ...(p.currency ? { currency: p.currency } : {}), ...(p.rate !== undefined ? { exchangeRate: p.rate } : {}) })} /></Field>
      <Field label="الخزينة / المصرف" required error={fieldErrors.cashAccountId}><Select placeholder="اختر" value={f.cashAccountId} onChange={(e) => setF({ cashAccountId: e.target.value })} options={lk.cashAccounts.filter((c) => c.currency === f.currency).map((c) => ({ value: c.id, label: c.nameAr }))} /></Field>
      <Field label="طريقة الدفع"><Select placeholder="—" value={f.paymentMethodId} onChange={(e) => setF({ paymentMethodId: e.target.value })} options={opts(lk.paymentMethods)} /></Field>
      <Field label="ملاحظات" className="sm:col-span-2"><Input value={f.notes} onChange={(e) => setF({ notes: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Button type="submit" loading={pending} disabled={!f.customerId || !f.amount}>حفظ وإصدار الإيصال</Button></div>
    </form>
  );
}
