'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../components/button';
import { Card, CardContent, CardHeader, CardTitle, Badge } from '../components/card';
import { Dialog } from '../components/dialog';
import { Field, Input, Select } from '../components/input';
import { DateInput } from '../components/date-input';
import { MoneyWithCurrency, type Cur } from '../components/money';
import { Money } from '../components/money-display';
import { useActor } from '../lib/actor-context';
import { useLookups, opts } from '../lib/lookups';
import { useSubmit } from '../lib/hooks';
import { formatDate, todayTripoli } from '@/domain/dates';
import type { OrderView } from './types';

export const COST_TYPES: Array<{ value: string; label: string; code: string }> = [
  { value: 'BID', label: 'سعر المزايدة', code: 'K' }, { value: 'AUCTION_FEE', label: 'رسوم المزاد', code: 'L' }, { value: 'US_TOWING', label: 'سحب داخلي أمريكا', code: 'M' },
  { value: 'CUSTOMS_ACTUAL', label: 'الجمارك الفعلية', code: 'R' }, { value: 'PORT_CLEARANCE', label: 'ميناء وتخليص', code: 'S' }, { value: 'LOCAL_TRANSPORT', label: 'نقل محلي', code: 'T' }, { value: 'REPAIR', label: 'إصلاح / صيانة', code: 'U' },
];

interface CostForm { id?: string; version?: number; costType: string; businessDate: string | null; amount: string; currency: Cur; exchangeRate: string; settlement: 'PAYABLE' | 'CASH'; supplierId: string; cashAccountId: string; description: string }

export function CostsSection({ o }: { o: OrderView }) {
  const actor = useActor();
  const router = useRouter();
  const lk = useLookups();
  const { submit, pending } = useSubmit();
  const [f, setF] = useState<CostForm | null>(null);
  if (o.costEntries === null) return null;
  const canEdit = actor.can('ORDERS', 'edit') && actor.field('cost.view');
  const open = (c?: OrderView) => setF(c ? { id: c.id, version: c.version, costType: c.costType, businessDate: c.businessDate.slice(0, 10), amount: Number(c.amount).toFixed(2), currency: c.currency, exchangeRate: c.exchangeRate, settlement: c.settlement, supplierId: c.supplierId ?? '', cashAccountId: c.cashAccountId ?? '', description: c.description ?? '' }
    : { costType: 'REPAIR', businessDate: todayTripoli(), amount: '', currency: 'USD', exchangeRate: lk?.todayRate ?? '', settlement: 'PAYABLE', supplierId: '', cashAccountId: '', description: '' });
  const typeLabel = Object.fromEntries(COST_TYPES.map((t) => [t.value, `${t.code} · ${t.label}`]));
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between"><CardTitle>بنود التكلفة</CardTitle>{canEdit && <Button size="sm" onClick={() => open()}>+ بند تكلفة</Button>}</CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-muted"><tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">البند</th><th className="p-2 text-end">المبلغ</th><th className="p-2 text-end">بالدولار</th><th className="p-2 text-start">الجهة</th><th className="p-2" /></tr></thead>
          <tbody>
            {o.costEntries.map((c: OrderView) => (
              <tr key={c.id} className="border-t">
                <td className="num p-2">{formatDate(c.businessDate.slice(0, 10))}</td>
                <td className="p-2">{typeLabel[c.costType]}{c.description && <span className="text-xs text-muted-foreground"> — {c.description}</span>}</td>
                <td className="p-2 text-end"><Money value={c.amount} currency={c.currency} /></td>
                <td className="p-2 text-end"><Money value={c.amountUsd} currency="USD" /></td>
                <td className="p-2">{c.settlement === 'CASH' ? <Badge tone="green">نقداً من خزينة</Badge> : c.supplier?.name ?? '—'}</td>
                <td className="p-2">{canEdit && <Button size="sm" variant="ghost" onClick={() => open(c)}>تعديل</Button>}</td>
              </tr>
            ))}
            {o.costEntries.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">لا توجد بنود تكلفة.</td></tr>}
          </tbody>
        </table>
      </CardContent>
      <Dialog open={!!f} onOpenChange={(v) => !v && setF(null)} title={f?.id ? 'تعديل بند تكلفة' : 'بند تكلفة جديد'}
        footer={f && <Button loading={pending} onClick={async () => {
          const body = { ...f, supplierId: f.settlement === 'PAYABLE' ? f.supplierId || null : null, cashAccountId: f.settlement === 'CASH' ? f.cashAccountId || null : null, exchangeRate: f.exchangeRate || null, description: f.description || null };
          const r = f.id ? await submit('PUT', `/api/orders/costs/${f.id}`, body, { success: 'تم الحفظ' }) : await submit('POST', `/api/orders/${o.id}/costs`, body, { success: 'تمت الإضافة وإعادة الاحتساب' });
          if (r) { setF(null); router.refresh(); }
        }}>حفظ</Button>}>
        {f && lk && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="البند"><Select value={f.costType} onChange={(e) => setF({ ...f, costType: e.target.value })} options={COST_TYPES.filter((t) => t.value !== 'CUSTOMS_ACTUAL' || actor.field('customs.override')).map((t) => ({ value: t.value, label: `${t.code} · ${t.label}` }))} /></Field>
            <Field label="التاريخ"><DateInput value={f.businessDate} onChange={(d) => setF({ ...f, businessDate: d })} /></Field>
            <Field label="المبلغ" className="sm:col-span-2"><MoneyWithCurrency amount={f.amount} currency={f.currency} rate={f.exchangeRate} canEditRate={actor.field('rate.edit')} onChange={(p) => setF({ ...f, ...(p.amount !== undefined ? { amount: p.amount } : {}), ...(p.currency ? { currency: p.currency } : {}), ...(p.rate !== undefined ? { exchangeRate: p.rate } : {}) })} /></Field>
            <Field label="طريقة السداد"><Select value={f.settlement} onChange={(e) => setF({ ...f, settlement: e.target.value as CostForm['settlement'] })} options={[{ value: 'PAYABLE', label: 'دين على مورد (يُسدد لاحقاً)' }, { value: 'CASH', label: 'مدفوع الآن من خزينة' }]} /></Field>
            {f.settlement === 'PAYABLE'
              ? <Field label="المورد"><Select placeholder="اختر" value={f.supplierId} onChange={(e) => setF({ ...f, supplierId: e.target.value })} options={opts(lk.suppliers)} /></Field>
              : <Field label="الخزينة"><Select placeholder="اختر" value={f.cashAccountId} onChange={(e) => setF({ ...f, cashAccountId: e.target.value })} options={lk.cashAccounts.map((c) => ({ value: c.id, label: `${c.nameAr} (${c.currency})` }))} /></Field>}
            <Field label="وصف" className="sm:col-span-2"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            {f.costType === 'CUSTOMS_ACTUAL' && <p className="text-xs text-amber-800 sm:col-span-2">إدخال الجمارك الفعلية يلغي التقدير ويستبدله بالقيمة الفعلية في التكلفة والمحاسبة تلقائياً.</p>}
          </div>
        )}
      </Dialog>
    </Card>
  );
}
