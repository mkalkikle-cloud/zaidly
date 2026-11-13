'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, PageHeader } from '@/ui/components/card';
import { Dialog } from '@/ui/components/dialog';
import { Field, Input, Select } from '@/ui/components/input';
import { DateInput } from '@/ui/components/date-input';
import { MoneyInput } from '@/ui/components/money';
import { SearchSelect } from '@/ui/components/search-select';
import { Tabs, TabPanel } from '@/ui/components/tabs';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { api } from '@/ui/lib/api-client';
import { formatDate, formatDateTime, todayTripoli } from '@/domain/dates';
import { formatNumber } from '@/domain/money';
import { cn } from '@/ui/lib/cn';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export function AccountingClient({ accounts, tb, periods, cash, openingDone }: { accounts: R[]; tb: R; periods: R[]; cash: R[]; openingDone: boolean }) {
  const [tab, setTab] = useState('tb');
  return (
    <div>
      <PageHeader title="المحاسبة" description="القيود تُنشأ تلقائياً من كل عملية. القيود اليدوية للأرصدة الافتتاحية والتسويات فقط." />
      <Tabs value={tab} onValueChange={setTab} tabs={[{ value: 'tb', label: 'ميزان المراجعة' }, { value: 'journal', label: 'اليومية' }, { value: 'gl', label: 'دفتر الأستاذ' }, { value: 'coa', label: 'دليل الحسابات' }, { value: 'manual', label: 'قيد يدوي' }, { value: 'opening', label: 'الأرصدة الافتتاحية' }, { value: 'periods', label: 'إغلاق الفترات' }]}>
        <TabPanel value="tb"><Trial tb={tb} /></TabPanel>
        <TabPanel value="journal"><Journal /></TabPanel>
        <TabPanel value="gl"><Ledger accounts={accounts} /></TabPanel>
        <TabPanel value="coa"><Coa accounts={accounts} /></TabPanel>
        <TabPanel value="manual"><Manual accounts={accounts} /></TabPanel>
        <TabPanel value="opening"><Opening cash={cash} done={openingDone} /></TabPanel>
        <TabPanel value="periods"><Periods periods={periods} /></TabPanel>
      </Tabs>
    </div>
  );
}

function Trial({ tb: initial }: { tb: R }) {
  const [tb, setTb] = useState(initial);
  const [r, setR] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  return (
    <div className="space-y-3">
      {!tb.balanced && <p className="rounded bg-red-600 p-3 font-bold text-white">تنبيه خطير: ميزان المراجعة غير متوازن! مدين {tb.totalDebit} ≠ دائن {tb.totalCredit}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <DateInput value={r.from} onChange={(d) => setR({ ...r, from: d })} /><DateInput value={r.to} onChange={(d) => setR({ ...r, to: d })} />
        <Button onClick={async () => setTb(await api('GET', `/api/accounting/trial?${r.from ? `from=${r.from}&` : ''}${r.to ? `to=${r.to}` : ''}`))}>تحديث</Button>
        <Button variant="outline" asChild><a href={`/api/export/trial?format=xlsx${r.from ? `&from=${r.from}` : ''}${r.to ? `&to=${r.to}` : ''}`}>Excel</a></Button>
        <Button variant="outline" asChild><a target="_blank" rel="noreferrer" href={`/api/export/trial?format=pdf${r.from ? `&from=${r.from}` : ''}${r.to ? `&to=${r.to}` : ''}`}>PDF</a></Button>
        {tb.balanced && <Badge tone="green">متوازن ✓</Badge>}
      </div>
      <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted"><tr><th className="p-2 text-start">الرمز</th><th className="p-2 text-start">الحساب</th><th className="p-2 text-end">مدين $</th><th className="p-2 text-end">دائن $</th></tr></thead>
        <tbody>{tb.rows.map((x: R) => <tr key={x.accountId} className="border-t"><td className="num p-2">{x.code}</td><td className="p-2">{x.nameAr}</td><td className="num p-2 text-end">{Number(x.debit) ? formatNumber(x.debit) : ''}</td><td className="num p-2 text-end">{Number(x.credit) ? formatNumber(x.credit) : ''}</td></tr>)}
          <tr className="border-t-2 bg-slate-50 font-bold"><td className="p-2" colSpan={2}>الإجمالي</td><td className="num p-2 text-end">{formatNumber(tb.totalDebit)}</td><td className="num p-2 text-end">{formatNumber(tb.totalCredit)}</td></tr></tbody>
      </table></CardContent></Card>
    </div>
  );
}

function Journal() {
  const [data, setData] = useState<R | null>(null);
  const [f, setF] = useState({ q: '', from: null as string | null, to: null as string | null, rev: false, page: 1 });
  const load = async (page = 1) => setData(await api('GET', `/api/accounting/journal?page=${page}${f.q ? `&q=${encodeURIComponent(f.q)}` : ''}${f.from ? `&from=${f.from}` : ''}${f.to ? `&to=${f.to}` : ''}${f.rev ? '&includeReversals=true' : ''}`));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Input className="max-w-xs" placeholder="بحث في البيان أو رقم القيد" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <DateInput value={f.from} onChange={(d) => setF({ ...f, from: d })} /><DateInput value={f.to} onChange={(d) => setF({ ...f, to: d })} />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={f.rev} onChange={(e) => setF({ ...f, rev: e.target.checked })} />إظهار القيود المعكوسة</label>
        <Button onClick={() => load(1)}>بحث</Button>
      </div>
      {data?.rows.map((e: R) => (
        <Card key={e.id} className={cn(!e.isActive && 'opacity-60')}><CardContent className="p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><p><span className="num font-bold">{e.entryNo}</span> · <span className="num">{formatDate(e.businessDate.slice(0, 10))}</span> · {e.descriptionAr}</p>
            <div className="flex gap-1">{e.kind === 'REVERSAL' && <Badge tone="gray">قيد عكسي</Badge>}{!e.isActive && e.kind !== 'REVERSAL' && <Badge tone="gray">معكوس</Badge>}{e.kind === 'MANUAL' && <Badge tone="amber">يدوي</Badge>}<span className="num text-xs text-muted-foreground">{formatDateTime(new Date(e.postedAt))}</span></div></div>
          <table className="mt-1 w-full text-xs"><tbody>{e.lines.map((l: R) => <tr key={l.id}><td className="num w-16">{l.account.code}</td><td>{l.account.nameAr}{l.memo && <span className="text-muted-foreground"> — {l.memo}</span>}</td><td className="num w-28 text-end">{Number(l.debitUsd) ? formatNumber(l.debitUsd) : ''}</td><td className="num w-28 text-end">{Number(l.creditUsd) ? formatNumber(l.creditUsd) : ''}</td><td className="num w-32 text-end text-muted-foreground">{l.currency !== 'USD' ? `${formatNumber(l.amountOriginal)} ${l.currency}` : ''}</td></tr>)}</tbody></table>
        </CardContent></Card>
      ))}
      {data && <div className="flex items-center justify-center gap-2"><Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => load(data.page - 1)}>السابق</Button><span className="num text-sm">{data.page} / {Math.max(1, Math.ceil(data.total / data.pageSize))}</span><Button size="sm" variant="outline" disabled={data.page * data.pageSize >= data.total} onClick={() => load(data.page + 1)}>التالي</Button></div>}
    </div>
  );
}

function Ledger({ accounts }: { accounts: R[] }) {
  const [acc, setAcc] = useState('');
  const [r, setR] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  const [data, setData] = useState<R | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Select className="max-w-sm" placeholder="اختر الحساب" value={acc} onChange={(e) => setAcc(e.target.value)} options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.nameAr}` }))} />
        <DateInput value={r.from} onChange={(d) => setR({ ...r, from: d })} /><DateInput value={r.to} onChange={(d) => setR({ ...r, to: d })} />
        <Button disabled={!acc} onClick={async () => setData(await api('GET', `/api/accounting/ledger?accountId=${acc}${r.from ? `&from=${r.from}` : ''}${r.to ? `&to=${r.to}` : ''}`))}>عرض</Button>
      </div>
      {data && <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-sm">
        <thead className="bg-muted"><tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">القيد</th><th className="p-2 text-start">البيان</th><th className="p-2 text-end">مدين</th><th className="p-2 text-end">دائن</th><th className="p-2 text-end">الرصيد</th></tr></thead>
        <tbody><tr className="bg-slate-50"><td className="p-2" colSpan={5}>الرصيد الافتتاحي</td><td className="num p-2 text-end">{formatNumber(data.opening)}</td></tr>
          {data.rows.map((x: R) => <tr key={x.id} className={cn('border-t', x.reversal && 'text-muted-foreground')}><td className="num p-2">{formatDate(x.date)}</td><td className="num p-2">{x.entryNo}</td><td className="p-2">{x.description}</td><td className="num p-2 text-end">{Number(x.debit) ? formatNumber(x.debit) : ''}</td><td className="num p-2 text-end">{Number(x.credit) ? formatNumber(x.credit) : ''}</td><td className="num p-2 text-end">{formatNumber(x.balance)}</td></tr>)}
          <tr className="bg-slate-50 font-bold"><td className="p-2" colSpan={5}>الرصيد الختامي</td><td className="num p-2 text-end">{formatNumber(data.closing)}</td></tr></tbody>
      </table></CardContent></Card>}
    </div>
  );
}

function Coa({ accounts }: { accounts: R[] }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const [n, setN] = useState<{ parentId: string; code: string; nameAr: string } | null>(null);
  const depth = (a: R): number => (a.parentId ? 1 + depth(accounts.find((x) => x.id === a.parentId) ?? {}) : 0);
  const TYPE: Record<string, string> = { ASSET: 'أصول', LIABILITY: 'خصوم', EQUITY: 'حقوق ملكية', REVENUE: 'إيرادات', COGS: 'تكلفة مبيعات', EXPENSE: 'مصاريف' };
  return (
    <Card><CardContent className="p-0">
      {actor.isAdmin && <div className="p-3"><Button size="sm" onClick={() => setN({ parentId: '', code: '', nameAr: '' })}>+ حساب فرعي</Button></div>}
      <table className="w-full text-sm"><tbody>{accounts.map((a) => (
        <tr key={a.id} className="border-t"><td className="num w-24 p-2">{a.code}</td><td className="p-2" style={{ paddingRight: `${depth(a) * 18 + 8}px` }}><span className={a.isPostable ? '' : 'font-bold'}>{a.nameAr}</span> {!a.isActive && <Badge tone="gray">موقوف</Badge>}</td><td className="p-2 text-xs text-muted-foreground">{TYPE[a.type]}</td><td className="p-2 text-xs">{a.isSystem ? 'أساسي' : ''}</td></tr>
      ))}</tbody></table>
      <Dialog open={!!n} onOpenChange={(v) => !v && setN(null)} title="حساب فرعي جديد"
        footer={n && <Button loading={pending} onClick={async () => { if (await submit('POST', '/api/accounting/accounts', { op: 'create', ...n }, { success: 'تمت الإضافة' })) { setN(null); router.refresh(); } }}>حفظ</Button>}>
        {n && <div className="grid gap-3">
          <Field label="الحساب الأب"><Select placeholder="اختر" value={n.parentId} onChange={(e) => setN({ ...n, parentId: e.target.value, code: accounts.find((a) => a.id === e.target.value)?.code ?? '' })} options={accounts.filter((a) => !a.isSystem || !a.isPostable).map((a) => ({ value: a.id, label: `${a.code} ${a.nameAr}` }))} /></Field>
          <Field label="الرمز" hint="يبدأ برمز الحساب الأب"><Input dir="ltr" value={n.code} onChange={(e) => setN({ ...n, code: e.target.value })} /></Field>
          <Field label="الاسم"><Input value={n.nameAr} onChange={(e) => setN({ ...n, nameAr: e.target.value })} /></Field>
        </div>}
      </Dialog>
    </CardContent></Card>
  );
}

function Manual({ accounts }: { accounts: R[] }) {
  const actor = useActor();
  const { submit, pending } = useSubmit();
  const blank = () => ({ accountId: '', debit: '', credit: '', customerId: null as string | null, supplierId: '' });
  const [f, setF] = useState({ date: todayTripoli() as string | null, desc: '', lines: [blank(), blank()] });
  if (!actor.can('ACCOUNTING', 'create')) return <p className="text-sm text-muted-foreground">القيود اليدوية للمدير والمحاسب فقط.</p>;
  const postable = accounts.filter((a) => a.isPostable && a.isActive && !['INVENTORY', 'COGS', 'ACCRUED_CUSTOMS', 'UNALLOCATED_SHIPPING'].includes(a.systemKey));
  const dr = f.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const cr = f.lines.reduce((s, l) => s + Number(l.credit || 0), 0);
  const balanced = Math.abs(dr - cr) < 0.005 && dr > 0;
  const sub = (id: string) => accounts.find((a) => a.id === id)?.subledger;
  return (
    <Card><CardContent className="space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]"><Field label="التاريخ"><DateInput value={f.date} onChange={(d) => setF({ ...f, date: d })} /></Field><Field label="البيان" required><Input value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></Field></div>
      {f.lines.map((l, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[1fr_9rem_9rem_14rem]">
          <Select placeholder="الحساب" value={l.accountId} onChange={(e) => setF({ ...f, lines: f.lines.map((x, j) => (j === i ? { ...x, accountId: e.target.value } : x)) })} options={postable.map((a) => ({ value: a.id, label: `${a.code} ${a.nameAr}` }))} />
          <MoneyInput placeholder="مدين" value={l.debit} onChange={(v) => setF({ ...f, lines: f.lines.map((x, j) => (j === i ? { ...x, debit: v, credit: v ? '' : x.credit } : x)) })} />
          <MoneyInput placeholder="دائن" value={l.credit} onChange={(v) => setF({ ...f, lines: f.lines.map((x, j) => (j === i ? { ...x, credit: v, debit: v ? '' : x.debit } : x)) })} />
          {sub(l.accountId) === 'CUSTOMER' ? <SearchSelect url={(q) => `/api/search/customers?q=${encodeURIComponent(q)}`} value={l.customerId} onChange={(id) => setF({ ...f, lines: f.lines.map((x, j) => (j === i ? { ...x, customerId: id } : x)) })} placeholder="العميل" /> : <span />}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => setF({ ...f, lines: [...f.lines, blank()] })}>+ سطر</Button>
        <span className={cn('num text-sm font-bold', balanced ? 'text-emerald-700' : 'text-red-700')}>مدين {dr.toFixed(2)} / دائن {cr.toFixed(2)} {balanced ? '✓ متوازن' : '✗ غير متوازن'}</span>
        <div className="flex-1" />
        <Button loading={pending} disabled={!balanced || !f.desc} onClick={async () => {
          const lines = f.lines.filter((l) => l.accountId && (l.debit || l.credit)).map((l) => ({ accountId: l.accountId, debit: l.debit || undefined, credit: l.credit || undefined, currency: 'USD', rate: '1', customerId: l.customerId }));
          if (await submit('POST', '/api/accounting/manual', { op: 'create', businessDate: f.date, descriptionAr: f.desc, lines }, { success: 'تم ترحيل القيد' })) setF({ date: todayTripoli(), desc: '', lines: [blank(), blank()] });
        }}>ترحيل القيد</Button>
      </div>
      <p className="text-xs text-muted-foreground">المبالغ بالدولار (العملة الأساسية للدفاتر). حسابات المخزون والتكلفة والجمارك المستحقة تُدار آلياً ولا تقبل قيوداً يدوية.</p>
    </CardContent></Card>
  );
}

function Opening({ cash, done }: { cash: R[]; done: boolean }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const [date, setDate] = useState<string | null>(todayTripoli());
  const [amounts, setAmounts] = useState<Record<string, { amount: string; rate: string }>>({});
  const [capital, setCapital] = useState('');
  const [customers, setCustomers] = useState<Array<{ customerId: string | null; amountUsd: string }>>([]);
  if (!actor.isAdmin) return <p className="text-sm text-muted-foreground">للمدير فقط.</p>;
  if (done) return <p className="rounded bg-emerald-50 p-3 text-sm">تم ترحيل الأرصدة الافتتاحية. لتعديلها اعكس القيد من اليومية ثم أعد الإدخال.</p>;
  return (
    <Card><CardContent className="space-y-3 p-4">
      <p className="text-sm text-muted-foreground">معالج بدء التشغيل: أدخل أرصدة الخزائن، ما على العملاء، ورأس المال. الفرق يُسجّل في «أرصدة افتتاحية». أرصدة الموردين تُضاف من القيد اليدوي إن وُجدت.</p>
      <Field label="تاريخ الأرصدة الافتتاحية"><DateInput value={date} onChange={setDate} /></Field>
      {cash.map((c) => (
        <div key={c.id} className="grid items-end gap-2 sm:grid-cols-[1fr_10rem_8rem]">
          <span className="text-sm font-semibold">{c.nameAr} ({c.currency})</span>
          <MoneyInput value={amounts[c.id]?.amount ?? ''} onChange={(v) => setAmounts({ ...amounts, [c.id]: { amount: v, rate: amounts[c.id]?.rate ?? '6.5' } })} />
          {c.currency === 'LYD' ? <Input dir="ltr" placeholder="السعر" value={amounts[c.id]?.rate ?? '6.5'} onChange={(e) => setAmounts({ ...amounts, [c.id]: { amount: amounts[c.id]?.amount ?? '', rate: e.target.value } })} /> : <span />}
        </div>
      ))}
      <p className="text-sm font-bold">أرصدة العملاء ($، موجب = على العميل)</p>
      {customers.map((c, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[1fr_10rem]">
          <SearchSelect url={(q) => `/api/search/customers?q=${encodeURIComponent(q)}`} value={c.customerId} onChange={(id) => setCustomers(customers.map((x, j) => (j === i ? { ...x, customerId: id } : x)))} />
          <Input dir="ltr" value={c.amountUsd} onChange={(e) => setCustomers(customers.map((x, j) => (j === i ? { ...x, amountUsd: e.target.value } : x)))} />
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => setCustomers([...customers, { customerId: null, amountUsd: '' }])}>+ عميل</Button>
      <Field label="رأس المال ($)"><MoneyInput value={capital} onChange={setCapital} /></Field>
      <Button loading={pending} onClick={async () => {
        const body = { businessDate: date, capitalUsd: capital || undefined, cash: Object.entries(amounts).filter(([, v]) => v.amount).map(([cashAccountId, v]) => ({ cashAccountId, amount: v.amount, rate: v.rate || '6.5' })), customers: customers.filter((c) => c.customerId && c.amountUsd).map((c) => ({ customerId: c.customerId!, amountUsd: c.amountUsd })), suppliers: [] };
        if (await submit('POST', '/api/accounting/opening', body, { success: 'تم ترحيل الأرصدة الافتتاحية' })) router.refresh();
      }}>ترحيل الأرصدة الافتتاحية</Button>
    </CardContent></Card>
  );
}

function Periods({ periods }: { periods: R[] }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const now = todayTripoli();
  const [y, setY] = useState(Number(now.slice(0, 4)));
  if (!actor.cap('period.edit_closed')) return <p className="text-sm text-muted-foreground">إغلاق الفترات للمدير فقط.</p>;
  const st = (m: number) => periods.find((p) => p.year === y && p.month === m)?.status ?? 'OPEN';
  return (
    <Card><CardContent className="space-y-3 p-4">
      <div className="flex items-center gap-2"><Button size="sm" variant="outline" onClick={() => setY(y - 1)}>السنة السابقة</Button><span className="num font-bold">{y}</span><Button size="sm" variant="outline" onClick={() => setY(y + 1)}>التالية</Button>
        <div className="flex-1" /><Button size="sm" variant="destructive" loading={pending} onClick={async () => { if (confirm(`إقفال السنة المالية ${y}؟ تُرحّل أرصدة الإيرادات والمصاريف إلى الأرباح المبقاة.`) && (await submit('POST', '/api/accounting/periods', { op: 'closeYear', year: y }, { success: 'تم إقفال السنة' }))) router.refresh(); }}>إقفال السنة</Button></div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <div key={m} className={cn('rounded border p-2 text-center text-sm', st(m) === 'CLOSED' && 'bg-slate-100')}>
            <p className="num font-bold">{m}/{y}</p>
            {st(m) === 'CLOSED' ? <><Badge tone="gray">مغلقة</Badge><Button size="sm" variant="ghost" onClick={async () => { const reason = prompt('سبب إعادة الفتح؟'); if (reason && (await submit('POST', '/api/accounting/periods', { op: 'reopen', year: y, month: m, reason }, { success: 'تمت إعادة الفتح' }))) router.refresh(); }}>إعادة فتح</Button></>
              : <><Badge tone="green">مفتوحة</Badge><Button size="sm" variant="ghost" onClick={async () => { if (await submit('POST', '/api/accounting/periods', { op: 'close', year: y, month: m }, { success: 'تم الإغلاق' })) router.refresh(); }}>إغلاق</Button></>}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">الفترة المغلقة لا تقبل أي قيد أو تعديل أو حذف بتاريخها حتى يعيد المدير فتحها (مع تسجيل السبب).</p>
    </CardContent></Card>
  );
}

export { formatDateTime };
