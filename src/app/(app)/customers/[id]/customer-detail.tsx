'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader, Stat } from '@/ui/components/card';
import { ConfirmDialog, Dialog } from '@/ui/components/dialog';
import { Field, Input, Select } from '@/ui/components/input';
import { DateInput } from '@/ui/components/date-input';
import { MoneyWithCurrency, MoneyInput, type Cur } from '@/ui/components/money';
import { SearchSelect } from '@/ui/components/search-select';
import { Money } from '@/ui/components/money-display';
import { CustomerForm } from '@/ui/forms/customer-form';
import { PaymentForm } from '@/ui/forms/payment-form';
import { DeleteEntityButton } from '@/ui/forms/delete-entity';
import { HistoryTimeline } from '@/ui/forms/history-timeline';
import { PortalAccess } from '@/ui/forms/portal-access';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { api } from '@/ui/lib/api-client';
import { formatDate, todayTripoli } from '@/domain/dates';
import { formatNumber } from '@/domain/money';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type A = any;
export function CustomerDetail({ data }: { data: A }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const c = data.customer;
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  const [adj, setAdj] = useState<{ kind: string; date: string | null; amount: string; currency: Cur; rate: string; reason: string } | null>(null);
  const [alloc, setAlloc] = useState<{ paymentId: string; orderId: string | null; amount: string; date: string | null } | null>(null);
  const [merge, setMerge] = useState<string | null>(null);
  const [block, setBlock] = useState(false);
  const [statement, setStatement] = useState<A | null>(null);
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  const refresh = () => router.refresh();
  const loadStatement = async () => setStatement(await api('GET', `/api/customers/${c.id}?statement=1${range.from ? `&from=${range.from}` : ''}${range.to ? `&to=${range.to}` : ''}`));
  return (
    <div className="space-y-4">
      <PageHeader title={c.name} description={`${c.customerCode} · ${c.phone1 ?? ''} ${c.phone2 ? `· ${c.phone2}` : ''}`}
        actions={<>
          {actor.can('PAYMENTS', 'create') && data.totals && <Button onClick={() => setPay(true)}>+ دفعة</Button>}
          {actor.can('CUSTOMERS', 'edit') && <Button variant="outline" onClick={() => setEdit(true)}>تعديل</Button>}
          {actor.isAdmin && <Button variant="outline" onClick={() => setAdj({ kind: 'DEBIT', date: todayTripoli(), amount: '', currency: 'USD', rate: '', reason: '' })}>تسوية يدوية</Button>}
          {actor.isAdmin && <Button variant="outline" onClick={() => setBlock(true)}>{c.isBlocked ? 'رفع الحظر' : 'حظر'}</Button>}
          {actor.isAdmin && <Button variant="outline" onClick={() => setMerge('')}>دمج في عميل آخر</Button>}
          {actor.can('CUSTOMERS', 'delete') && <DeleteEntityButton entityType="Customer" entityId={c.id} label={`العميل ${c.name}`} onDone={() => router.push('/customers')} />}
        </>} />
      {c.isBlocked && <p className="rounded bg-red-50 p-2 text-sm font-semibold text-red-700">العميل محظور: {c.blockedReason}</p>}
      {data.duplicates.length > 0 && <p className="rounded bg-amber-50 p-2 text-sm text-amber-900">تنبيه: نفس رقم الهاتف مسجل لـ {data.duplicates.map((d: A) => <Link key={d.id} className="font-bold underline" href={`/customers/${d.id}`}>{d.name} ({d.customerCode}) </Link>)}</p>}
      {data.totals && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="عدد السيارات" value={data.totals.cars} />
          <Stat label="إجمالي المبيعات" value={<Money value={data.totals.salesUsd} currency="USD" />} sub={Number(data.totals.byCurrency.LYD.sales) ? `منها ${formatNumber(data.totals.byCurrency.LYD.sales)} د.ل` : undefined} />
          <Stat label="إجمالي المدفوع" value={<Money value={data.totals.paidUsd} currency="USD" />} />
          <Stat label="المتبقي على العميل" tone={Number(data.totals.remainingUsd) > 0 ? 'red' : 'green'} value={<Money value={data.totals.remainingUsd} currency="USD" />}
            sub={<>{Number(data.totals.byCurrency.USD.remaining) ? `$ ${formatNumber(data.totals.byCurrency.USD.remaining)} ` : ''}{Number(data.totals.byCurrency.LYD.remaining) ? `· ${formatNumber(data.totals.byCurrency.LYD.remaining)} د.ل` : ''}</>} />
        </div>
      )}
      <Card>
        <CardHeader><CardTitle>السيارات</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-muted"><tr><th className="p-2 text-start">الطلبية</th><th className="p-2 text-start">السيارة</th><th className="p-2 text-start">الحاوية</th><th className="p-2 text-start">الحالة</th>{data.totals && <><th className="p-2 text-end">السعر</th><th className="p-2 text-end">المدفوع</th><th className="p-2 text-end">المتبقي</th></>}</tr></thead>
            <tbody>{data.orders.map((o: A) => (
              <tr key={o.id} className="border-t hover:bg-accent/40">
                <td className="p-2"><Link className="num font-bold text-primary" href={`/orders/${o.id}`}>{o.orderNo}</Link></td>
                <td className="p-2">{o.modelText} {o.modelYear} <span className="num text-xs text-muted-foreground">…{o.vin.slice(-6)}</span></td>
                <td className="num p-2">{o.container?.containerNo ?? '—'}</td>
                <td className="p-2"><Badge>{o.status.nameAr}</Badge></td>
                {data.totals && <><td className="p-2 text-end"><Money value={o.wNet} currency={o.dealCurrency} /></td><td className="p-2 text-end"><Money value={o.abPaid} currency={o.dealCurrency} /></td><td className="p-2 text-end font-bold"><Money value={Number(o.salePrice) ? o.acRemaining : null} currency={o.dealCurrency} /></td></>}
              </tr>
            ))}</tbody>
          </table>
        </CardContent>
      </Card>
      {data.unallocated.length > 0 && (
        <Card><CardHeader><CardTitle>دفعات مقدمة غير مخصصة</CardTitle></CardHeader><CardContent className="space-y-2">
          {data.unallocated.map((u: A) => (
            <div key={u.id} className="flex items-center justify-between text-sm"><span className="num">{u.receiptNo} — المتبقي غير المخصص: <Money value={u.remaining} currency={u.currency} /></span>
              {actor.can('PAYMENTS', 'edit') && <Button size="sm" onClick={() => setAlloc({ paymentId: u.id, orderId: null, amount: u.remaining, date: todayTripoli() })}>تخصيص لسيارة</Button>}</div>
          ))}
        </CardContent></Card>
      )}
      {data.totals && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-end justify-between gap-2"><CardTitle>كشف الحساب</CardTitle>
            <div className="flex flex-wrap items-end gap-2">
              <DateInput value={range.from} onChange={(d) => setRange({ ...range, from: d })} />
              <DateInput value={range.to} onChange={(d) => setRange({ ...range, to: d })} />
              <Button size="sm" onClick={loadStatement}>عرض</Button>
              {actor.can('CUSTOMERS', 'print') && <Button size="sm" variant="outline" asChild><a target="_blank" rel="noreferrer" href={`/api/documents/statement/${c.id}?${range.from ? `from=${range.from}&` : ''}${range.to ? `to=${range.to}` : ''}`}>PDF</a></Button>}
            </div>
          </CardHeader>
          {statement && (
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead className="bg-muted"><tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">البيان</th><th className="p-2 text-start">الطلبية</th><th className="p-2 text-end">مدين $</th><th className="p-2 text-end">دائن $</th><th className="p-2 text-end">الرصيد $</th></tr></thead>
                <tbody>
                  <tr className="bg-slate-50"><td className="p-2" colSpan={5}>الرصيد الافتتاحي</td><td className="num p-2 text-end">{formatNumber(statement.opening)}</td></tr>
                  {statement.rows.map((r: A, i: number) => <tr key={i} className={`border-t ${r.reversal ? 'text-muted-foreground' : ''}`}><td className="num p-2">{formatDate(r.date)}</td><td className="p-2">{r.description}</td><td className="num p-2">{r.orderNo}</td><td className="num p-2 text-end">{Number(r.debit) ? formatNumber(r.debit) : ''}</td><td className="num p-2 text-end">{Number(r.credit) ? formatNumber(r.credit) : ''}</td><td className="num p-2 text-end font-semibold">{formatNumber(r.balance)}</td></tr>)}
                  <tr className="bg-slate-50 font-bold"><td className="p-2" colSpan={5}>الرصيد الختامي (موجب = على العميل)</td><td className="num p-2 text-end">{formatNumber(statement.closing)}</td></tr>
                </tbody>
              </table>
            </CardContent>
          )}
        </Card>
      )}
      <PortalAccess customerId={c.id} defaultPhone={c.phone1 ?? c.phone2 ?? null} customerName={c.name} />
      <HistoryTimeline module="CUSTOMERS" entityType="Customer" entityId={c.id} />
      <Dialog wide open={edit} onOpenChange={setEdit} title="تعديل العميل">
        <CustomerForm initial={{ id: c.id, version: c.version, name: c.name, phone1: c.phone1 ?? '', phone2: c.phone2 ?? '', nationalId: c.nationalId ?? '', cityId: c.cityId ?? '', address: c.address ?? '', notes: c.notes ?? '' }} onSaved={() => { setEdit(false); refresh(); }} />
      </Dialog>
      <Dialog wide open={pay} onOpenChange={setPay} title={`دفعة من ${c.name}`}>
        <PaymentForm draftKey={`pay-c-${c.id}`} lockCustomer initial={{ customerId: c.id, customerLabel: c.name }} onSaved={(p) => { setPay(false); refresh(); window.open(`/api/documents/receipt/${p.id}`, '_blank'); }} />
      </Dialog>
      <Dialog open={!!adj} onOpenChange={(v) => !v && setAdj(null)} title="تسوية يدوية على حساب العميل"
        footer={adj && <Button loading={pending} onClick={async () => { if (await submit('POST', `/api/customers/${c.id}`, { op: 'adjust', kind: adj.kind, businessDate: adj.date, amount: adj.amount, currency: adj.currency, exchangeRate: adj.rate || null, reason: adj.reason }, { success: 'تم تسجيل التسوية' })) { setAdj(null); refresh(); } }}>حفظ</Button>}>
        {adj && <div className="grid gap-3">
          <Field label="النوع"><Select value={adj.kind} onChange={(e) => setAdj({ ...adj, kind: e.target.value })} options={[{ value: 'DEBIT', label: 'مدينة (زيادة ما على العميل)' }, { value: 'CREDIT', label: 'دائنة (تخفيض ما على العميل)' }]} /></Field>
          <Field label="التاريخ"><DateInput value={adj.date} onChange={(d) => setAdj({ ...adj, date: d })} /></Field>
          <Field label="المبلغ"><MoneyWithCurrency amount={adj.amount} currency={adj.currency} rate={adj.rate} canEditRate={actor.field('rate.edit')} onChange={(p) => setAdj({ ...adj, ...(p.amount !== undefined ? { amount: p.amount } : {}), ...(p.currency ? { currency: p.currency } : {}), ...(p.rate !== undefined ? { rate: p.rate } : {}) })} /></Field>
          <Field label="السبب" required><Input value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} /></Field>
          <p className="text-xs text-muted-foreground">لإشعار دائن على سيارة محددة استخدم «خصم» من صفحة السيارة (يعتمده المدير).</p>
        </div>}
      </Dialog>
      <Dialog open={!!alloc} onOpenChange={(v) => !v && setAlloc(null)} title="تخصيص دفعة مقدمة لسيارة"
        footer={alloc && <Button loading={pending} disabled={!alloc.orderId} onClick={async () => { if (await submit('POST', '/api/payments/allocate', { paymentId: alloc.paymentId, orderId: alloc.orderId, amount: alloc.amount, businessDate: alloc.date }, { success: 'تم التخصيص' })) { setAlloc(null); refresh(); } }}>تخصيص</Button>}>
        {alloc && <div className="grid gap-3">
          <Field label="السيارة"><SearchSelect url={(q) => `/api/search/orders?q=${encodeURIComponent(q)}&customerId=${c.id}`} value={alloc.orderId} onChange={(id) => setAlloc({ ...alloc, orderId: id })} /></Field>
          <Field label="المبلغ"><MoneyInput value={alloc.amount} onChange={(v) => setAlloc({ ...alloc, amount: v })} /></Field>
          <Field label="تاريخ التخصيص"><DateInput value={alloc.date} onChange={(d) => setAlloc({ ...alloc, date: d })} /></Field>
        </div>}
      </Dialog>
      <Dialog open={merge !== null} onOpenChange={(v) => !v && setMerge(null)} title={`دمج «${c.name}» في عميل آخر`}
        footer={<Button variant="destructive" loading={pending} disabled={!merge} onClick={async () => { if (await submit('POST', `/api/customers/${c.id}`, { op: 'mergeInto', targetId: merge }, { success: 'تم الدمج' })) router.push(`/customers/${merge}`); }}>دمج نهائي</Button>}>
        <p className="mb-2 text-sm">ستُنقل كل السيارات والدفعات والتسويات وقيودها المحاسبية إلى العميل المختار، ويُحذف هذا العميل.</p>
        <SearchSelect url={(q) => `/api/search/customers?q=${encodeURIComponent(q)}`} value={merge || null} onChange={(id) => setMerge(id ?? '')} />
      </Dialog>
      <ConfirmDialog open={block} onOpenChange={setBlock} requireReason={!c.isBlocked} title={c.isBlocked ? 'رفع الحظر' : 'حظر العميل'} message={c.isBlocked ? 'رفع الحظر عن العميل؟' : 'لن يمكن ربط طلبيات جديدة بهذا العميل.'} loading={pending}
        onConfirm={async (reason) => { if (await submit('POST', `/api/customers/${c.id}`, { op: 'block', blocked: !c.isBlocked, reason: reason || null }, { success: 'تم' })) { setBlock(false); refresh(); } }} />
    </div>
  );
}
