'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle, PageHeader, Stat } from '@/ui/components/card';
import { Dialog } from '@/ui/components/dialog';
import { Field, Input, Select } from '@/ui/components/input';
import { DateInput } from '@/ui/components/date-input';
import { MoneyWithCurrency, type Cur } from '@/ui/components/money';
import { Money } from '@/ui/components/money-display';
import { useActor } from '@/ui/lib/actor-context';
import { useLookups } from '@/ui/lib/lookups';
import { useSubmit } from '@/ui/lib/hooks';
import { formatDate, todayTripoli } from '@/domain/dates';
import { formatNumber } from '@/domain/money';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
const KINDS = [['ADVANCE', 'سلفة (من خزينة)'], ['SALARY_PAYMENT', 'صرف راتب مستحق (من خزينة)'], ['BONUS', 'مكافأة'], ['DEDUCTION', 'خصم'], ['ADVANCE_RECOVERY', 'استرداد سلفة من المستحقات']] as const;
export function EmployeeDetail({ st }: { st: R }) {
  const actor = useActor();
  const router = useRouter();
  const lk = useLookups();
  const { submit, pending } = useSubmit();
  const e = st.employee;
  const [f, setF] = useState<{ kind: string; date: string | null; amount: string; currency: Cur; rate: string; cashAccountId: string; note: string } | null>(null);
  useEffect(() => { if (lk && f && !f.rate) setF({ ...f, rate: lk.todayRate }); }, [lk, f]);
  const needsCash = f && (f.kind === 'ADVANCE' || f.kind === 'SALARY_PAYMENT');
  return (
    <div className="space-y-4">
      <PageHeader title={e.fullName} description={e.jobTitle ?? ''} actions={actor.can('EMPLOYEES', 'create') && <Button onClick={() => setF({ kind: 'ADVANCE', date: todayTripoli(), amount: '', currency: e.salaryCurrency, rate: '', cashAccountId: '', note: '' })}>+ حركة</Button>} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="الراتب" value={<Money value={e.salaryAmount} currency={e.salaryCurrency} />} />
        <Stat label="رصيد السلف (عليه)" value={<Money value={st.advancesUsd} currency="USD" />} />
        <Stat label="مستحقات له" value={<Money value={st.payableUsd} currency="USD" />} />
      </div>
      <Card><CardHeader><CardTitle>كشف حساب الموظف</CardTitle></CardHeader><CardContent className="overflow-x-auto p-0">
        <table className="w-full text-sm"><thead className="bg-muted"><tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">البيان</th><th className="p-2 text-start">الحساب</th><th className="p-2 text-end">مدين $</th><th className="p-2 text-end">دائن $</th><th className="p-2 text-end">الأصل</th></tr></thead>
          <tbody>{st.rows.map((r: R) => <tr key={r.id} className="border-t"><td className="num p-2">{formatDate(r.date)}</td><td className="p-2">{r.description}</td><td className="p-2">{r.account}</td><td className="num p-2 text-end">{Number(r.debit) ? formatNumber(r.debit) : ''}</td><td className="num p-2 text-end">{Number(r.credit) ? formatNumber(r.credit) : ''}</td><td className="p-2 text-end"><Money value={r.original} currency={r.currency} /></td></tr>)}</tbody></table>
      </CardContent></Card>
      <Dialog open={!!f} onOpenChange={(v) => !v && setF(null)} title="حركة موظف"
        footer={f && <Button loading={pending} onClick={async () => { if (await submit('POST', '/api/employees/tx', { employeeId: e.id, kind: f.kind, businessDate: f.date, amount: f.amount, currency: f.currency, exchangeRate: f.rate || null, cashAccountId: needsCash ? f.cashAccountId : null, note: f.note || null }, { success: 'تم الحفظ والترحيل' })) { setF(null); router.refresh(); } }}>حفظ</Button>}>
        {f && lk && <div className="grid gap-3">
          <Field label="النوع"><Select value={f.kind} onChange={(ev) => setF({ ...f, kind: ev.target.value })} options={KINDS.map(([value, label]) => ({ value, label }))} /></Field>
          <Field label="التاريخ"><DateInput value={f.date} onChange={(d) => setF({ ...f, date: d })} /></Field>
          <Field label="المبلغ"><MoneyWithCurrency amount={f.amount} currency={f.currency} rate={f.rate} canEditRate={actor.field('rate.edit')} onChange={(p) => setF({ ...f, ...(p.amount !== undefined ? { amount: p.amount } : {}), ...(p.currency ? { currency: p.currency, cashAccountId: '' } : {}), ...(p.rate !== undefined ? { rate: p.rate } : {}) })} /></Field>
          {needsCash && <Field label="الخزينة"><Select placeholder="اختر" value={f.cashAccountId} onChange={(ev) => setF({ ...f, cashAccountId: ev.target.value })} options={lk.cashAccounts.filter((c) => c.currency === f.currency).map((c) => ({ value: c.id, label: c.nameAr }))} /></Field>}
          <Field label="ملاحظة"><Input value={f.note} onChange={(ev) => setF({ ...f, note: ev.target.value })} /></Field>
        </div>}
      </Dialog>
    </div>
  );
}
