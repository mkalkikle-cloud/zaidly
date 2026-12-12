'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Car, KeyRound, LogOut, MapPin, X } from 'lucide-react';
import { api, ApiError } from '@/ui/lib/api-client';
import { formatNumber } from '@/domain/money';
import { formatDate } from '@/domain/dates';
import type { portalOverview } from '@/services/portal.service';

type Data = Awaited<ReturnType<typeof portalOverview>>;
const cur = (c: string) => (c === 'USD' ? '$' : 'د.ل');
const money = (v: string | null, c: string) => (v === null ? '—' : c === 'USD' ? `$${formatNumber(v)}` : `${formatNumber(v)} د.ل`);

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'yellow' }) {
  return <div className={`rounded-2xl border p-5 ${tone === 'yellow' ? 'bg-brand-yellow' : 'bg-white'}`}><p className="text-sm font-semibold text-slate-700">{label}</p><p className="num mt-1 text-right text-3xl font-extrabold text-brand-navy">{value}</p>{sub && <p className="num text-right text-sm text-slate-700">{sub}</p>}</div>;
}

export function PortalClient({ data }: { data: Data }) {
  const router = useRouter();
  const [pw, setPw] = useState(false);
  const rate = Number(data.lydPerUsd);
  const remaining = Number(data.totals.remainingUsd);
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-extrabold text-brand-navy">أهلاً {data.customer.name}</h1><p className="num text-right text-sm text-slate-600">{data.customer.code}</p></div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setPw(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-semibold"><KeyRound className="h-4 w-4" aria-hidden /> تغيير كلمة السر</button>
          <button type="button" onClick={async () => { await api('POST', '/api/portal/logout', {}); router.replace('/portal/login'); router.refresh(); }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-semibold"><LogOut className="h-4 w-4" aria-hidden /> خروج</button>
        </div>
      </div>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))]">
        <Stat label="عدد سياراتك" value={String(data.totals.cars)} />
        <Stat label="اللي دفعته" value={`$${formatNumber(data.totals.paidUsd)}`} sub={`${formatNumber(Number(data.totals.paidUsd) * rate, 0)} د.ل تقريباً`} />
        <Stat label={remaining < 0 ? 'رصيد لك' : 'المتبقي عليك'} value={`$${formatNumber(Math.abs(remaining))}`} sub={`${formatNumber(Math.abs(remaining) * rate, 0)} د.ل تقريباً`} tone="yellow" />
      </div>

      <section className="rounded-2xl border bg-white p-5">
        <h2 className="mb-4 text-xl font-bold text-brand-navy">سياراتي</h2>
        {data.cars.length === 0 ? <p className="text-slate-600">ما فيش سيارات مسجلة على حسابك توا.</p> : (
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr))]">
            {data.cars.map((c) => (
              <div key={c.orderNo} className="flex flex-col gap-2 rounded-xl border p-4">
                <div className="flex items-start gap-3">
                  <span className="inline-flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-brand-blue/10 text-brand-blue"><Car className="h-6 w-6" aria-hidden /></span>
                  <div className="min-w-0 flex-1"><p className="font-bold text-brand-navy">{[c.make, c.model].filter(Boolean).join(' ')} <span className="num">{c.year}</span></p><p className="text-xs text-slate-500"><span className="num">{c.orderNo}</span></p><p className="text-xs text-slate-500">رقم الشاصي ينتهي بـ <span className="num">{c.vinLast6}</span></p></div>
                  <span className="rounded-full bg-brand-blue/10 px-2.5 py-0.5 text-xs font-bold text-brand-blue-dark">{c.statusAr}</span>
                </div>
                {c.location && <p className="flex items-center gap-1.5 text-sm text-slate-600"><MapPin className="h-4 w-4" aria-hidden />{c.location}</p>}
                {c.eta && ['PRE_SHIPPING', 'LOADED', 'IN_TRANSIT'].includes(c.category) && <p className="text-sm text-slate-600">الوصول المتوقع: {formatDate(c.eta)}</p>}
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center text-xs">
                  <div><p className="text-slate-500">السعر</p><p className="num font-bold">{money(c.money.total, c.money.currency)}</p></div>
                  <div><p className="text-slate-500">المدفوع</p><p className="num font-bold">{money(c.money.paid, c.money.currency)}</p></div>
                  <div><p className="text-slate-500">المتبقي</p><p className="num font-bold">{money(c.money.remaining, c.money.currency)}</p></div>
                </div>
                {c.trackingToken && <Link href={`/track/${c.trackingToken}`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-navy text-sm font-bold text-white">تتبع السيارة والصور</Link>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border bg-white p-5">
        <h2 className="mb-4 text-xl font-bold text-brand-navy">كشف الحساب</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-0 overflow-hidden rounded-xl border text-sm">
            <thead><tr className="bg-slate-50 text-brand-navy">
              <th scope="col" className="border-b p-3 text-right">التاريخ</th><th scope="col" className="border-b p-3 text-right">البيان</th><th scope="col" className="border-b p-3 text-right">السيارة</th>
              <th scope="col" className="border-b p-3 text-left">مدين $</th><th scope="col" className="border-b p-3 text-left">دائن $</th><th scope="col" className="border-b p-3 text-left">الرصيد $</th>
            </tr></thead>
            <tbody>
              {data.statement.rows.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-slate-500">ما فيش حركات مسجلة توا.</td></tr>}
              {data.statement.rows.map((r, i) => (
                <tr key={i}>
                  <td className="num border-b p-3 text-right text-slate-600">{formatDate(r.date)}</td>
                  <th scope="row" className="border-b p-3 text-right font-semibold">{r.description}{r.currency !== 'USD' && <span className="num block text-xs font-normal text-slate-500">{formatNumber(r.original)} {cur(r.currency)}</span>}</th>
                  <td className="num border-b p-3 text-right text-slate-600">{r.orderNo ?? '—'}</td>
                  <td className="num border-b p-3 text-left text-red-700">{Number(r.debit) ? formatNumber(r.debit) : ''}</td>
                  <td className="num border-b p-3 text-left text-green-700">{Number(r.credit) ? formatNumber(r.credit) : ''}</td>
                  <td className="num border-b p-3 text-left font-semibold">{formatNumber(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">الرصيد الموجب يعني مبلغ عليك، والسالب رصيد لك. الأرقام بالدولار حسب دفاتر الشركة.</p>
      </section>

      {pw && <PasswordDialog onClose={() => setPw(false)} />}
    </div>
  );
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pw-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form className="relative w-full max-w-sm space-y-4 rounded-2xl bg-white p-6" onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        try {
          await api('POST', '/api/portal/password', { current, next });
          setMsg({ ok: true, text: 'تم تغيير كلمة السر.' });
        } catch (err) {
          setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'تعذر التغيير.' });
        } finally {
          setPending(false);
        }
      }}>
        <button type="button" aria-label="إغلاق" onClick={onClose} className="absolute left-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-slate-100"><X className="h-5 w-5" aria-hidden /></button>
        <h2 id="pw-title" className="text-xl font-extrabold text-brand-navy">تغيير كلمة السر</h2>
        <div><label htmlFor="pw-cur" className="mb-1.5 block text-sm font-bold">كلمة السر الحالية</label><input id="pw-cur" type="password" dir="ltr" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className="h-12 w-full rounded-xl border px-4" /></div>
        <div><label htmlFor="pw-new" className="mb-1.5 block text-sm font-bold">كلمة السر الجديدة (8 على الأقل)</label><input id="pw-new" type="password" dir="ltr" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className="h-12 w-full rounded-xl border px-4" /></div>
        {msg && <p role="status" className={`text-sm font-semibold ${msg.ok ? 'text-green-700' : 'text-red-700'}`}>{msg.text}</p>}
        <button type="submit" disabled={pending} className="h-12 w-full rounded-xl bg-brand-blue font-bold text-white disabled:opacity-60">حفظ</button>
      </form>
    </div>
  );
}
