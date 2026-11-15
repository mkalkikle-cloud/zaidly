'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, PageHeader, Spinner } from '@/ui/components/card';
import { DateInput } from '@/ui/components/date-input';
import { Select } from '@/ui/components/input';
import { Tabs, TabPanel } from '@/ui/components/tabs';
import { Money } from '@/ui/components/money-display';
import { api, ApiError } from '@/ui/lib/api-client';
import { formatPercent } from '@/domain/money';
import { todayTripoli } from '@/domain/dates';
import { cn } from '@/ui/lib/cn';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
type Cur = 'USD' | 'LYD';

const qs = (o: Record<string, string | null | undefined>) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&');

function useReport(kind: string, params: Record<string, string | null | undefined>) {
  const [data, setData] = useState<R | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true); setErr(null);
    try { setData(await api('GET', `/api/reports/${kind}?${qs(params)}`)); } catch (e) { setErr(e instanceof ApiError ? e.message : 'تعذر التحميل'); } finally { setLoading(false); }
  };
  return { data, err, loading, load };
}

function Toolbar({ kind, range, setRange, onLoad, extra, cur, setCur, asOf }: { kind: string; range: { from: string | null; to: string | null }; setRange: (r: { from: string | null; to: string | null }) => void; onLoad: () => void; extra?: Record<string, string>; cur?: Cur; setCur?: (c: Cur) => void; asOf?: boolean }) {
  const q = qs({ from: asOf ? null : range.from, to: range.to, ...extra });
  return (
    <div className="flex flex-wrap items-end gap-2 print:hidden">
      {!asOf && <label className="text-sm">من <DateInput value={range.from} onChange={(d) => setRange({ ...range, from: d })} /></label>}
      <label className="text-sm">{asOf ? 'حتى تاريخ' : 'إلى'} <DateInput value={range.to} onChange={(d) => setRange({ ...range, to: d })} /></label>
      <Button onClick={onLoad}>عرض</Button>
      {setCur && <div className="flex overflow-hidden rounded border">{(['USD', 'LYD'] as const).map((c) => <button key={c} type="button" className={cn('px-3 py-1.5 text-sm', cur === c ? 'bg-primary text-primary-foreground' : 'bg-white')} onClick={() => setCur(c)}>{c === 'USD' ? 'دولار' : 'دينار'}</button>)}</div>}
      <div className="flex-1" />
      <Button variant="outline" asChild><a href={`/api/export/${kind}?format=xlsx&${q}`}>Excel</a></Button>
      <Button variant="outline" asChild><a target="_blank" rel="noreferrer" href={`/api/export/${kind}?format=pdf&${q}`}>PDF</a></Button>
    </div>
  );
}

const firstOfYear = () => `${todayTripoli().slice(0, 4)}-01-01`;

export function ReportsClient() {
  const [tab, setTab] = useState('pl');
  return (
    <div>
      <PageHeader title="التقارير المالية" description="كل الأرقام من دفتر الأستاذ مباشرة. الدينار في قائمة الدخل = مجموع قيم الدينار المجمّدة لكل عملية." />
      <Tabs value={tab} onValueChange={setTab} tabs={[{ value: 'pl', label: 'قائمة الدخل' }, { value: 'bs', label: 'الميزانية العمومية' }, { value: 'cashflow', label: 'التدفقات النقدية' }, { value: 'aging', label: 'أعمار الديون' }, { value: 'profit', label: 'تحليل الأرباح' }]}>
        <TabPanel value="pl"><PL /></TabPanel>
        <TabPanel value="bs"><BS /></TabPanel>
        <TabPanel value="cashflow"><CF /></TabPanel>
        <TabPanel value="aging"><Aging /></TabPanel>
        <TabPanel value="profit"><Profit /></TabPanel>
      </Tabs>
    </div>
  );
}

function State({ loading, err }: { loading: boolean; err: string | null }) {
  if (loading) return <div className="p-6 text-center"><Spinner /></div>;
  if (err) return <p className="rounded bg-red-50 p-3 text-sm text-red-700">{err}</p>;
  return null;
}

function Row({ label, v, cur, bold, indent, neg }: { label: string; v: R; cur: Cur; bold?: boolean; indent?: boolean; neg?: boolean }) {
  const val = v ? (cur === 'USD' ? v.usd : v.lyd) : null;
  return <tr className={cn('border-t', bold && 'bg-slate-50 font-bold')}><td className={cn('p-2', indent && 'ps-8')}>{label}</td><td className="p-2 text-end">{val !== null && <Money value={neg ? String(-Number(val)) : val} currency={cur} />}</td></tr>;
}

function PL() {
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({ from: firstOfYear(), to: todayTripoli() });
  const [cur, setCur] = useState<Cur>('USD');
  const r = useReport('pl', range);
  useEffect(() => { r.load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  return (
    <div className="space-y-3">
      <Toolbar kind="pl" range={range} setRange={setRange} onLoad={r.load} cur={cur} setCur={setCur} />
      <State loading={r.loading} err={r.err} />
      {d && <Card><CardContent className="p-0"><table className="w-full text-sm"><tbody>
        <Row label="المبيعات" v={d.sales} cur={cur} />
        <Row label="خصومات مسموح بها" v={d.discounts} cur={cur} indent />
        <Row label="صافي المبيعات" v={d.netSales} cur={cur} bold />
        <Row label="تكلفة السيارات المباعة" v={d.cogs} cur={cur} neg />
        <Row label="مجمل الربح" v={d.grossProfit} cur={cur} bold />
        <Row label="إيراد غرامات" v={d.fineIncome} cur={cur} indent />
        <Row label="أرباح/خسائر فروق العملة" v={d.fxGain} cur={cur} indent />
        <Row label="إيرادات أخرى" v={d.otherIncome} cur={cur} indent />
        <Row label="إجمالي الإيرادات الأخرى" v={d.totalOtherIncome} cur={cur} bold />
        {d.expenses.map((e: R) => <Row key={e.code} label={`${e.code} ${e.nameAr}`} v={e} cur={cur} indent neg />)}
        <Row label="إجمالي المصاريف" v={d.totalExpenses} cur={cur} bold neg />
        <tr className="border-t-2 bg-emerald-50 text-base font-bold"><td className="p-3">صافي الربح</td><td className="p-3 text-end"><Money value={cur === 'USD' ? d.netProfit.usd : d.netProfit.lyd} currency={cur} /></td></tr>
      </tbody></table></CardContent></Card>}
    </div>
  );
}

function Section({ title, lines, total }: { title: string; lines: R[]; total: string }) {
  return (<>
    <tr className="bg-muted font-bold"><td className="p-2" colSpan={2}>{title}</td></tr>
    {lines.map((l) => <tr key={l.code} className="border-t"><td className="p-2 ps-6"><span className="num text-muted-foreground">{l.code}</span> {l.nameAr}</td><td className="p-2 text-end"><Money value={l.usd} currency="USD" /></td></tr>)}
    <tr className="border-t bg-slate-50 font-bold"><td className="p-2">إجمالي {title}</td><td className="p-2 text-end"><Money value={total} currency="USD" /></td></tr>
  </>);
}

function BS() {
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({ from: null, to: todayTripoli() });
  const r = useReport('bs', { to: range.to });
  useEffect(() => { r.load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  return (
    <div className="space-y-3">
      <Toolbar kind="bs" range={range} setRange={setRange} onLoad={r.load} asOf />
      <State loading={r.loading} err={r.err} />
      {d && <>
        <div className="flex flex-wrap gap-2">{d.balanced ? <Badge tone="green">الأصول = الخصوم + حقوق الملكية ✓</Badge> : <Badge tone="red">غير متوازنة!</Badge>}<span className="num text-xs text-muted-foreground">سعر الصرف في التاريخ: {d.rate}</span></div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Card><CardContent className="p-0"><table className="w-full text-sm"><tbody><Section title="الأصول" lines={d.assets} total={d.totalAssets} /></tbody></table></CardContent></Card>
          <Card><CardContent className="p-0"><table className="w-full text-sm"><tbody>
            <Section title="الخصوم" lines={d.liabilities} total={d.totalLiabilities} />
            <tr className="bg-muted font-bold"><td className="p-2" colSpan={2}>حقوق الملكية</td></tr>
            {d.equity.map((l: R) => <tr key={l.code} className="border-t"><td className="p-2 ps-6"><span className="num text-muted-foreground">{l.code}</span> {l.nameAr}</td><td className="p-2 text-end"><Money value={l.usd} currency="USD" /></td></tr>)}
            <tr className="border-t"><td className="p-2 ps-6">ربح الفترة الحالية (غير مقفل)</td><td className="p-2 text-end"><Money value={d.currentProfit} currency="USD" /></td></tr>
            <tr className="border-t bg-slate-50 font-bold"><td className="p-2">إجمالي حقوق الملكية</td><td className="p-2 text-end"><Money value={d.totalEquity} currency="USD" /></td></tr>
            <tr className="border-t-2 bg-emerald-50 font-bold"><td className="p-2">الخصوم + حقوق الملكية</td><td className="p-2 text-end"><Money value={String(Number(d.totalLiabilities) + Number(d.totalEquity))} currency="USD" /></td></tr>
          </tbody></table></CardContent></Card>
        </div>
      </>}
    </div>
  );
}

function CF() {
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({ from: firstOfYear(), to: todayTripoli() });
  const r = useReport('cashflow', range);
  useEffect(() => { r.load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  return (
    <div className="space-y-3">
      <Toolbar kind="cashflow" range={range} setRange={setRange} onLoad={r.load} />
      <State loading={r.loading} err={r.err} />
      {d && <>
        <Card><CardContent className="p-0"><table className="w-full text-sm">
          <thead className="bg-muted"><tr><th className="p-2 text-start">البند</th><th className="p-2 text-end">مقبوضات $</th><th className="p-2 text-end">مدفوعات $</th><th className="p-2 text-end">الصافي $</th></tr></thead>
          <tbody>{d.rows.map((x: R) => <tr key={x.key} className="border-t"><td className="p-2">{x.labelAr}</td><td className="p-2 text-end"><Money value={x.inflow} currency="USD" /></td><td className="p-2 text-end"><Money value={x.outflow} currency="USD" /></td><td className="p-2 text-end font-semibold"><Money value={x.net} currency="USD" /></td></tr>)}
            <tr className="border-t-2 bg-slate-50 font-bold"><td className="p-2" colSpan={3}>صافي التغير في النقدية</td><td className="p-2 text-end"><Money value={d.net} currency="USD" /></td></tr></tbody>
        </table></CardContent></Card>
        <Card><CardContent className="p-0"><table className="w-full text-sm">
          <thead className="bg-muted"><tr><th className="p-2 text-start">الخزينة / الحساب</th><th className="p-2 text-end">الرصيد بعملته</th><th className="p-2 text-end">المعادل $</th></tr></thead>
          <tbody>{d.byAccount.map((x: R) => <tr key={x.nameAr} className="border-t"><td className="p-2">{x.nameAr}</td><td className="p-2 text-end"><Money value={x.native} currency={x.currency} /></td><td className="p-2 text-end"><Money value={x.usd} currency="USD" /></td></tr>)}</tbody>
        </table></CardContent></Card>
      </>}
    </div>
  );
}

function Aging() {
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({ from: null, to: todayTripoli() });
  const r = useReport('aging', { to: range.to });
  useEffect(() => { r.load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  return (
    <div className="space-y-3">
      <Toolbar kind="aging" range={range} setRange={setRange} onLoad={r.load} asOf />
      <State loading={r.loading} err={r.err} />
      {d && <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-sm">
        <thead className="bg-muted"><tr><th className="p-2 text-start">العميل</th><th className="p-2 text-end">0–30</th><th className="p-2 text-end">31–60</th><th className="p-2 text-end">61–90</th><th className="p-2 text-end">+90</th><th className="p-2 text-end">الإجمالي $</th></tr></thead>
        <tbody>{d.rows.map((x: R) => <tr key={x.customer.id} className="border-t align-top"><td className="p-2"><a className="font-semibold text-primary hover:underline" href={`/customers/${x.customer.id}`}>{x.customer.name}</a><div className="text-xs text-muted-foreground">{x.orders.map((o: R) => <span key={o.orderNo} className="num me-2">{o.orderNo} ({o.days} يوم)</span>)}</div></td>
          {(['b0', 'b31', 'b61', 'b91'] as const).map((k) => <td key={k} className={cn('p-2 text-end', k === 'b91' && Number(x[k]) > 0 && 'bg-red-50')}>{Number(x[k]) ? <Money value={x[k]} currency="USD" /> : ''}</td>)}
          <td className="p-2 text-end font-bold"><Money value={x.total} currency="USD" /></td></tr>)}
          <tr className="border-t-2 bg-slate-50 font-bold"><td className="p-2">الإجمالي</td>{(['b0', 'b31', 'b61', 'b91', 'total'] as const).map((k) => <td key={k} className="p-2 text-end"><Money value={d.totals[k]} currency="USD" /></td>)}</tr></tbody>
      </table>
      <p className="p-2 text-xs text-muted-foreground">صفقات الدينار محوّلة للدولار بسعر {d.rate} لغرض الترتيب فقط.</p></CardContent></Card>}
    </div>
  );
}

function Profit() {
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({ from: firstOfYear(), to: todayTripoli() });
  const [by, setBy] = useState('car');
  const r = useReport('profit', { ...range, by });
  useEffect(() => { r.load(); }, [by]); // eslint-disable-line react-hooks/exhaustive-deps
  const d: R[] | null = r.data;
  const tot = (k: string) => (d ?? []).reduce((s, x) => s + Number(x[k]), 0).toFixed(2);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2"><Select className="w-44" value={by} onChange={(e) => setBy(e.target.value)} options={[{ value: 'car', label: 'لكل سيارة' }, { value: 'container', label: 'لكل حاوية' }, { value: 'make', label: 'لكل نوع' }, { value: 'month', label: 'لكل شهر' }]} /></div>
      <Toolbar kind="profit" range={range} setRange={setRange} onLoad={r.load} extra={{ by }} />
      <p className="text-xs text-muted-foreground">يشمل السيارات المسعّرة (سعر بيع &gt; 0) حسب تاريخ الشراء — مطابق لعمود الربح في ملف Excel.</p>
      <State loading={r.loading} err={r.err} />
      {d && <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-sm">
        <thead className="bg-muted"><tr><th className="p-2 text-start">{by === 'car' ? 'الطلب' : 'المجموعة'}</th><th className="p-2 text-start">{by === 'car' ? 'السيارة / العميل' : 'عدد السيارات'}</th><th className="p-2 text-end">المبيعات $</th><th className="p-2 text-end">التكلفة $</th><th className="p-2 text-end">الربح $</th><th className="p-2 text-end">الهامش</th></tr></thead>
        <tbody>{d.map((x) => <tr key={x.key} className="border-t"><td className="num p-2">{x.key}{by === 'car' && !x.sold && <Badge tone="amber">غير مؤكد</Badge>}</td><td className="p-2">{by === 'car' ? <>{x.label}<span className="text-muted-foreground"> — {x.customer ?? ''}</span></> : <span className="num">{x.count}</span>}</td>
          <td className="p-2 text-end"><Money value={x.salesUsd} currency="USD" /></td><td className="p-2 text-end"><Money value={x.costUsd} currency="USD" /></td><td className="p-2 text-end font-semibold"><Money value={x.profitUsd} currency="USD" /></td><td className="num p-2 text-end">{x.margin ? formatPercent(x.margin) : '—'}</td></tr>)}
          <tr className="border-t-2 bg-slate-50 font-bold"><td className="p-2" colSpan={2}>الإجمالي</td><td className="p-2 text-end"><Money value={tot('salesUsd')} currency="USD" /></td><td className="p-2 text-end"><Money value={tot('costUsd')} currency="USD" /></td><td className="p-2 text-end"><Money value={tot('profitUsd')} currency="USD" /></td><td className="num p-2 text-end">{Number(tot('salesUsd')) > 0 ? formatPercent((Number(tot('profitUsd')) / Number(tot('salesUsd'))).toFixed(6)) : '—'}</td></tr></tbody>
      </table></CardContent></Card>}
    </div>
  );
}
