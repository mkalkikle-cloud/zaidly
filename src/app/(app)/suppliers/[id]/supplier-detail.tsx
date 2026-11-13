'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Card, CardContent, PageHeader, Stat } from '@/ui/components/card';
import { Dialog } from '@/ui/components/dialog';
import { Checkbox, Field, Input, Select } from '@/ui/components/input';
import { DateInput } from '@/ui/components/date-input';
import { DateRangeFilter } from '@/ui/components/date-range-filter';
import { MoneyWithCurrency, type Cur } from '@/ui/components/money';
import { Money } from '@/ui/components/money-display';
import { useActor } from '@/ui/lib/actor-context';
import { useLookups } from '@/ui/lib/lookups';
import { useSubmit } from '@/ui/lib/hooks';
import { formatDate, todayTripoli } from '@/domain/dates';
import { formatNumber } from '@/domain/money';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export function SupplierDetail({ st }: { st: R }) {
  const actor = useActor();
  const router = useRouter();
  const lk = useLookups();
  const { submit, pending } = useSubmit();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ businessDate: todayTripoli() as string | null, amount: '', currency: st.supplier.defaultCurrency as Cur, exchangeRate: '', cashAccountId: '', isAdvance: false, notes: '' });
  useEffect(() => { if (lk && !f.exchangeRate) setF((x) => ({ ...x, exchangeRate: lk.todayRate })); }, [lk, f.exchangeRate]);
  return (
    <div className="space-y-4">
      <PageHeader title={st.supplier.name} description="كشف حساب المورد (بالدولار مع العملة الأصلية لكل حركة)" actions={actor.can('SUPPLIERS', 'create') && <Button onClick={() => setOpen(true)}>+ سداد / دفعة مقدمة</Button>} />
      <DateRangeFilter />
      <div className="grid gap-3 sm:grid-cols-2"><Stat label="الرصيد الافتتاحي" value={<Money value={st.opening} currency="USD" />} /><Stat label="المستحق للمورد الآن" tone={Number(st.closing) > 0 ? 'red' : 'green'} value={<Money value={st.closing} currency="USD" />} /></div>
      <Card><CardContent className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-muted"><tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">القيد</th><th className="p-2 text-start">البيان</th><th className="p-2 text-end">مستحق له</th><th className="p-2 text-end">مدفوع</th><th className="p-2 text-end">الأصل</th><th className="p-2 text-end">الرصيد $</th></tr></thead>
          <tbody>{st.rows.map((r: R) => (
            <tr key={r.id} className={`border-t ${r.reversal ? 'text-muted-foreground' : ''}`}>
              <td className="num p-2">{formatDate(r.date)}</td><td className="num p-2">{r.entryNo}</td><td className="p-2">{r.description}</td>
              <td className="num p-2 text-end">{Number(r.charge) ? formatNumber(r.charge) : ''}</td><td className="num p-2 text-end">{Number(r.paid) ? formatNumber(r.paid) : ''}</td>
              <td className="p-2 text-end"><Money value={r.original} currency={r.currency} /></td><td className="num p-2 text-end font-semibold">{formatNumber(r.balance)}</td>
            </tr>
          ))}</tbody>
        </table>
      </CardContent></Card>
      <Dialog open={open} onOpenChange={setOpen} title={`دفعة للمورد ${st.supplier.name}`}
        footer={<Button loading={pending} onClick={async () => { if (await submit('POST', '/api/suppliers/payments', { supplierId: st.supplier.id, ...f, exchangeRate: f.exchangeRate || null, notes: f.notes || null }, { success: 'تم السداد والترحيل' })) { setOpen(false); router.refresh(); } }}>حفظ</Button>}>
        {lk && <div className="grid gap-3">
          <Field label="التاريخ"><DateInput value={f.businessDate} onChange={(d) => setF({ ...f, businessDate: d })} /></Field>
          <Field label="المبلغ"><MoneyWithCurrency amount={f.amount} currency={f.currency} rate={f.exchangeRate} canEditRate={actor.field('rate.edit')} onChange={(p) => setF({ ...f, ...(p.amount !== undefined ? { amount: p.amount } : {}), ...(p.currency ? { currency: p.currency, cashAccountId: '' } : {}), ...(p.rate !== undefined ? { exchangeRate: p.rate } : {}) })} /></Field>
          <Field label="من خزينة"><Select placeholder="اختر" value={f.cashAccountId} onChange={(e) => setF({ ...f, cashAccountId: e.target.value })} options={lk.cashAccounts.filter((c) => c.currency === f.currency).map((c) => ({ value: c.id, label: c.nameAr }))} /></Field>
          <Checkbox checked={f.isAdvance} onChange={(v) => setF({ ...f, isAdvance: v })} label="دفعة مقدمة (قبل استلام فاتورة)" />
          <Field label="ملاحظات"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </div>}
      </Dialog>
    </div>
  );
}
