'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader } from '@/ui/components/card';
import { Dialog } from '@/ui/components/dialog';
import { Field, Input, Select } from '@/ui/components/input';
import { DateInput } from '@/ui/components/date-input';
import { MoneyInput, CurrencySelect, type Cur } from '@/ui/components/money';
import { Money } from '@/ui/components/money-display';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { invalidateLookups } from '@/ui/lib/lookups';
import { todayTripoli } from '@/domain/dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export function EmployeesClient({ data }: { data: { employees: R[]; runs: R[]; users: R[] } }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const [f, setF] = useState<R | null>(null);
  const [pr, setPr] = useState<{ year: number; month: number; date: string | null } | null>(null);
  const now = todayTripoli();
  return (
    <div className="space-y-4">
      <PageHeader title="الموظفون والرواتب" actions={<>
        {actor.can('EMPLOYEES', 'create') && <Button variant="outline" onClick={() => setPr({ year: Number(now.slice(0, 4)), month: Number(now.slice(5, 7)), date: now })}>إعداد كشف رواتب</Button>}
        {actor.can('EMPLOYEES', 'create') && <Button onClick={() => setF({ fullName: '', phone: '', jobTitle: '', hireDate: null, salaryAmount: '', salaryCurrency: 'LYD', commissionAmount: '', commissionCurrency: 'USD', userId: '' })}>+ موظف</Button>}
      </>} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data.employees.map((e) => (
          <Card key={e.id} className={e.isActive ? '' : 'opacity-60'}>
            <CardContent className="space-y-1 p-4 text-sm">
              <div className="flex justify-between"><Link href={`/employees/${e.id}`} className="font-bold text-primary">{e.fullName}</Link>{e.user && <Badge tone="blue">{e.user.username}</Badge>}</div>
              <p className="text-muted-foreground">{e.jobTitle ?? '—'}</p>
              <p>الراتب: <Money value={e.salaryAmount} currency={e.salaryCurrency} />{e.commissionAmount && <> · عمولة/سيارة: <Money value={e.commissionAmount} currency={e.commissionCurrency} /></>}</p>
              {actor.can('EMPLOYEES', 'edit') && <Button size="sm" variant="ghost" onClick={() => setF({ ...e, hireDate: e.hireDate?.slice(0, 10) ?? null, salaryAmount: Number(e.salaryAmount).toFixed(2), commissionAmount: e.commissionAmount ? Number(e.commissionAmount).toFixed(2) : '', userId: e.userId ?? '' })}>تعديل</Button>}
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle>كشوف الرواتب</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {data.runs.map((r) => (
            <div key={r.id} className="rounded border p-3 text-sm">
              <div className="flex items-center justify-between"><p className="font-bold">رواتب <span className="num">{r.periodMonth}/{r.periodYear}</span></p>
                <div className="flex gap-2">{r.status === 'POSTED' ? <Badge tone="green">مرحّل</Badge> : <><Badge tone="amber">مسودة</Badge>{actor.can('EMPLOYEES', 'approve') && <Button size="sm" loading={pending} onClick={async () => { if (await submit('POST', '/api/employees/payroll', { op: 'post', runId: r.id }, { success: 'تم الترحيل' })) router.refresh(); }}>ترحيل</Button>}</>}</div></div>
              <table className="mt-2 w-full text-xs"><thead><tr><th className="text-start">الموظف</th><th className="text-end">الأساسي</th><th className="text-end">مكافآت</th><th className="text-end">خصومات</th><th className="text-end">استرداد سلف</th><th className="text-end">الصافي</th></tr></thead>
                <tbody>{r.lines.map((l: R) => <tr key={l.id}><td>{l.employee.fullName}</td><td className="text-end"><Money value={l.base} currency={l.currency} /></td><td className="text-end"><Money value={l.bonuses} currency={l.currency} /></td><td className="text-end"><Money value={l.deductions} currency={l.currency} /></td><td className="text-end"><Money value={l.advanceRecovery} currency={l.currency} /></td><td className="text-end font-bold"><Money value={l.net} currency={l.currency} /></td></tr>)}</tbody></table>
            </div>
          ))}
          {data.runs.length === 0 && <p className="text-center text-sm text-muted-foreground">لا توجد كشوف رواتب.</p>}
        </CardContent>
      </Card>
      <Dialog wide open={!!f} onOpenChange={(v) => !v && setF(null)} title={f?.id ? 'تعديل موظف' : 'موظف جديد'}
        footer={f && <Button loading={pending} onClick={async () => {
          const body = { fullName: f.fullName, phone: f.phone || null, jobTitle: f.jobTitle || null, hireDate: f.hireDate || null, salaryAmount: f.salaryAmount || '0', salaryCurrency: f.salaryCurrency, commissionAmount: f.commissionAmount || null, commissionCurrency: f.commissionAmount ? f.commissionCurrency : null, userId: f.userId || null, isActive: f.isActive ?? true, version: f.version };
          if (f.id ? await submit('PUT', `/api/employees/${f.id}`, body, { success: 'تم الحفظ' }) : await submit('POST', '/api/employees', body, { success: 'تمت الإضافة' })) { invalidateLookups(); setF(null); router.refresh(); }
        }}>حفظ</Button>}>
        {f && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الاسم" required><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
          <Field label="المسمى الوظيفي"><Input value={f.jobTitle ?? ''} onChange={(e) => setF({ ...f, jobTitle: e.target.value })} /></Field>
          <Field label="الهاتف"><Input dir="ltr" value={f.phone ?? ''} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="تاريخ التعيين"><DateInput value={f.hireDate} onChange={(d) => setF({ ...f, hireDate: d })} /></Field>
          <Field label="الراتب الشهري"><div className="grid grid-cols-[1fr_8rem] gap-2"><MoneyInput value={f.salaryAmount} onChange={(v) => setF({ ...f, salaryAmount: v })} /><CurrencySelect value={f.salaryCurrency as Cur} onChange={(c) => setF({ ...f, salaryCurrency: c })} /></div></Field>
          <Field label="عمولة لكل سيارة مباعة (اختياري)"><div className="grid grid-cols-[1fr_8rem] gap-2"><MoneyInput value={f.commissionAmount} onChange={(v) => setF({ ...f, commissionAmount: v })} /><CurrencySelect value={f.commissionCurrency as Cur} onChange={(c) => setF({ ...f, commissionCurrency: c })} /></div></Field>
          <Field label="حساب المستخدم المرتبط"><Select placeholder="—" value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })} options={data.users.map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` }))} /></Field>
          {f.id && <Field label="الحالة"><Select value={f.isActive === false ? '0' : '1'} onChange={(e) => setF({ ...f, isActive: e.target.value === '1' })} options={[{ value: '1', label: 'نشط' }, { value: '0', label: 'موقوف' }]} /></Field>}
        </div>}
      </Dialog>
      <Dialog open={!!pr} onOpenChange={(v) => !v && setPr(null)} title="إعداد كشف رواتب"
        footer={pr && <Button loading={pending} onClick={async () => { if (await submit('POST', '/api/employees/payroll', { op: 'prepare', year: pr.year, month: pr.month, businessDate: pr.date }, { success: 'تم إعداد الكشف — راجعه ثم رحّله' })) { setPr(null); router.refresh(); } }}>إعداد</Button>}>
        {pr && <div className="grid gap-3 sm:grid-cols-3">
          <Field label="السنة"><Input dir="ltr" type="number" value={pr.year} onChange={(e) => setPr({ ...pr, year: Number(e.target.value) })} /></Field>
          <Field label="الشهر"><Input dir="ltr" type="number" min={1} max={12} value={pr.month} onChange={(e) => setPr({ ...pr, month: Number(e.target.value) })} /></Field>
          <Field label="تاريخ الاستحقاق"><DateInput value={pr.date} onChange={(d) => setPr({ ...pr, date: d })} /></Field>
          <p className="text-xs text-muted-foreground sm:col-span-3">يشمل الكشف الرواتب الأساسية، ومكافآت وخصومات الشهر المسجلة. استرداد السلف يُسجَّل من صفحة الموظف.</p>
        </div>}
      </Dialog>
    </div>
  );
}
