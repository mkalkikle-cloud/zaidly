'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, PageHeader } from '@/ui/components/card';
import { DateInput } from '@/ui/components/date-input';
import { Money } from '@/ui/components/money-display';
import { api } from '@/ui/lib/api-client';
import { formatDate } from '@/domain/dates';
import { formatNumber } from '@/domain/money';
import { cn } from '@/ui/lib/cn';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;

const KPIS: Array<[string, string, ('red' | 'green')?]> = [
  ['auctionPurchase', 'مشتريات المزاد'], ['oceanShipping', 'الشحن البحري'], ['customs', 'الجمارك'], ['portTransportRepair', 'الميناء والنقل والصيانة'], ['totalCost', 'إجمالي التكلفة'],
  ['totalSales', 'إجمالي المبيعات'], ['profitSold', 'ربح السيارات المسعّرة', 'green'], ['generalExpenses', 'المصاريف العامة', 'red'], ['netProfit', 'صافي الربح', 'green'],
  ['paidByCustomers', 'المدفوع من العملاء'], ['remainingOnCustomers', 'المتبقي على العملاء', 'red'],
];
const CAT_COLOR: Record<string, string> = { PRE_SHIPPING: 'bg-slate-100', LOADED: 'bg-sky-50', IN_TRANSIT: 'bg-blue-50', ARRIVED: 'bg-amber-50', DOMESTIC: 'bg-orange-50', READY: 'bg-emerald-50', DELIVERED: 'bg-green-100', CANCELLED: 'bg-red-50' };

export function DashboardClient({ name, initial, charts, showProfit }: { name: string; initial: R; charts: R[]; showProfit: boolean }) {
  const [d, setD] = useState(initial);
  const [r, setR] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  const [loading, setLoading] = useState(false);
  const apply = async (range = r) => { setLoading(true); try { setD(await api('GET', `/api/dashboard?${range.from ? `from=${range.from}&` : ''}${range.to ? `to=${range.to}` : ''}`)); } finally { setLoading(false); } };
  const a = d.alerts;
  const alertCount = a.overdueAuction.length + a.arriving.length + a.pendingFines.length + a.overdueBalances.length + (a.pendingDiscounts || 0);
  return (
    <div className="space-y-4">
      <PageHeader title={`مرحباً ${name}`} description="لوحة التحكم — الأرقام حسب تاريخ شراء السيارة (مثل ملف Excel)" />
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">من <DateInput value={r.from} onChange={(x) => setR({ ...r, from: x })} /></label>
        <label className="text-sm">إلى <DateInput value={r.to} onChange={(x) => setR({ ...r, to: x })} /></label>
        <Button loading={loading} onClick={() => apply()}>تطبيق</Button>
        <Button variant="ghost" onClick={() => { const e = { from: null, to: null }; setR(e); apply(e); }}>كل الفترات</Button>
        <span className="num ms-auto text-xs text-muted-foreground">سعر اليوم: {d.rate} د.ل/$ · قيم الدينار تقريبية بسعر اليوم</span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">عدد السيارات</p><p className="num mt-1 text-2xl font-bold">{formatNumber(d.kpis.carCount, 0)}</p></CardContent></Card>
        {KPIS.map(([k, label, tone]) => d.kpis[k] && (
          <Card key={k}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p>
            <p className={cn('mt-1 text-lg font-bold', tone === 'green' && 'text-emerald-700', tone === 'red' && 'text-red-700')}><Money value={d.kpis[k].usd} currency="USD" /></p>
            <p className="text-xs text-muted-foreground"><Money value={d.kpis[k].lyd} currency="LYD" approx={k !== 'generalExpenses'} /></p></CardContent></Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardContent className="p-4">
          <p className="mb-2 font-bold">المبيعات {showProfit && 'والأرباح'} الشهرية ($ — حسب تاريخ البيع)</p>
          <div className="h-64" dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={charts}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend /><Bar dataKey="sales" name="المبيعات" fill="#1e3a8a" />{showProfit && <Bar dataKey="profit" name="الربح" fill="#059669" />}</BarChart></ResponsiveContainer></div>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="mb-2 font-bold">سيارات مباعة شهرياً</p>
          <div className="h-64" dir="ltr"><ResponsiveContainer width="100%" height="100%"><LineChart data={charts}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Line dataKey="cars" name="سيارات" stroke="#b45309" strokeWidth={2} /></LineChart></ResponsiveContainer></div>
        </CardContent></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardContent className="p-4">
          <p className="mb-2 font-bold">السيارات حسب الحالة</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{d.byStatus.map((s: R) => <Link key={s.id} href={`/orders?status=${s.id}`} className={cn('rounded border p-2 hover:shadow', CAT_COLOR[s.category])}><p className="text-xs">{s.nameAr}</p><p className="num text-xl font-bold">{s.count}</p></Link>)}</div>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="mb-2 font-bold">حسب المزاد</p>
          <table className="w-full text-sm"><tbody>{d.byAuction.map((x: R) => <tr key={x.nameAr} className="border-t"><td className="p-2">{x.nameAr}</td><td className="num p-2 text-center">{x.count}</td><td className="p-2 text-end">{x.purchaseUsd !== null && <Money value={x.purchaseUsd} currency="USD" />}</td></tr>)}</tbody></table>
        </CardContent></Card>
      </div>

      <Card><CardContent className="space-y-3 p-4">
        <p className="font-bold">التنبيهات {alertCount > 0 && <Badge tone="red">{alertCount}</Badge>}</p>
        {alertCount === 0 && <p className="text-sm text-muted-foreground">لا توجد تنبيهات ✓</p>}
        {a.overdueAuction.length > 0 && <Alert title="تجاوزت مهلة سداد المزاد" tone="red">{a.overdueAuction.map((o: R) => <Link key={o.id} href={`/orders/${o.id}`} className="num me-3 text-primary hover:underline">{o.orderNo} ({formatDate(String(o.adAuctionDeadline).slice(0, 10))})</Link>)}</Alert>}
        {a.arriving.length > 0 && <Alert title="حاويات تصل خلال 14 يوماً" tone="blue">{a.arriving.map((c: R) => <Link key={c.id} href={`/containers/${c.id}`} className="num me-3 text-primary hover:underline">{c.containerNo} — {formatDate(String(c.eta).slice(0, 10))} ({c.carCount} سيارات)</Link>)}</Alert>}
        {a.overdueBalances.length > 0 && <Alert title="أرصدة متأخرة على العملاء" tone="amber">{a.overdueBalances.map((o: R) => <Link key={o.id} href={`/orders/${o.id}`} className="me-3 text-primary hover:underline"><span className="num">{o.orderNo}</span> {o.customer?.name} — <Money value={o.acRemaining} currency={o.dealCurrency} /></Link>)}</Alert>}
        {a.pendingFines.length > 0 && <Alert title="غرامات معلّقة" tone="amber">{a.pendingFines.map((f: R) => <Link key={f.id} href={f.order ? `/orders/${f.order.id}` : '/fines'} className="me-3 text-primary hover:underline">{f.order?.orderNo ?? f.container?.containerNo} — <Money value={f.amount} currency={f.currency} /></Link>)}</Alert>}
        {a.pendingDiscounts > 0 && <Alert title="خصومات بانتظار الاعتماد" tone="amber"><Link href="/discounts" className="text-primary hover:underline">{a.pendingDiscounts} خصم</Link></Alert>}
      </CardContent></Card>
    </div>
  );
}

function Alert({ title, tone, children }: { title: string; tone: 'red' | 'amber' | 'blue'; children: React.ReactNode }) {
  return <div className={cn('rounded border-s-4 p-3 text-sm', tone === 'red' && 'border-red-600 bg-red-50', tone === 'amber' && 'border-amber-500 bg-amber-50', tone === 'blue' && 'border-blue-600 bg-blue-50')}><p className="mb-1 font-semibold">{title}</p><div className="flex flex-wrap gap-y-1">{children}</div></div>;
}
