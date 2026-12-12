'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, Ship, Truck } from 'lucide-react';
import { calculateQuote, statesOf, type Load, type WebsitePricing } from '@/domain/quote';
import type { Auction } from '@/domain/auction-fees';
import { formatNumber } from '@/domain/money';
import { formatDate } from '@/domain/dates';
import { RequestForm } from '@/ui/site/request-form';

const usd = (v: string | null) => (v === null ? '—' : `$${formatNumber(v, 2)}`);

function Pills<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold text-brand-navy">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, l]) => (
          <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${value === v ? 'border-2 border-brand-blue bg-brand-blue/10 font-bold text-brand-blue-dark' : 'border bg-white text-slate-800'}`}>{l}</button>
        ))}
      </div>
    </fieldset>
  );
}

function Step({ n, title }: { n: number; title: string }) {
  return <div className="flex items-center gap-2.5"><span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-blue font-extrabold text-white">{n}</span><h3 className="text-lg font-bold text-brand-navy">{title}</h3></div>;
}

export function CalculatorClient({ pricing, lydPerUsd }: { pricing: WebsitePricing; lydPerUsd: string }) {
  const states = useMemo(() => statesOf(pricing), [pricing]);
  const defaultYard = Math.max(0, pricing.yards.findIndex((y) => y.state === 'GA' && y.name === 'Atlanta East'));
  const [auction, setAuction] = useState<Auction>('COPART');
  const [bid, setBid] = useState('6500');
  const [lot, setLot] = useState('');
  const [state, setState] = useState(pricing.yards[defaultYard]?.state ?? states[0]?.code ?? '');
  const [yardIndex, setYardIndex] = useState(defaultYard);
  const [load, setLoad] = useState<Load>(4);
  const stateYards = states.find((s) => s.code === state)?.yards ?? [];
  const yi = stateYards.includes(yardIndex) ? yardIndex : stateYards[0] ?? 0;
  const q = calculateQuote(pricing, { auction, bidUsd: /^\d+(\.\d+)?$/.test(bid) ? bid : '0', yardIndex: yi, load, lydPerUsd });
  const rows: Array<[string, string | null]> = [['سعر المزايدة', q.bidUsd], ['رسوم المزاد', q.feesUsd], ['السحب من الساحة للمستودع', q.towUsd], ['الشحن البحري لين الخمس', q.oceanUsd], [`عمولة الحوالة (${formatNumber((Number(pricing.transferFactor) - 1) * 100, 0)}%)`, q.transferUsd], ['خدمة زايدلي', q.serviceUsd]];
  return (
    <div className="mt-6 flex flex-wrap items-start gap-6">
      <div className="min-w-0 flex-[999_1_560px] space-y-6 rounded-2xl border bg-white p-6">
        <Step n={1} title="السيارة والمزاد" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="c-lot" className="mb-1.5 block text-sm font-bold text-brand-navy">رقم اللوت أو رابط السيارة (اختياري)</label><input id="c-lot" dir="ltr" value={lot} onChange={(e) => setLot(e.target.value)} placeholder="45872216" className="num h-12 w-full rounded-xl border px-4" /></div>
          <div><label htmlFor="c-bid" className="mb-1.5 block text-sm font-bold text-brand-navy">سعر المزايدة المتوقع ($)</label><input id="c-bid" dir="ltr" inputMode="decimal" value={bid} onChange={(e) => setBid(e.target.value.replace(/[^\d.]/g, ''))} className="num h-12 w-full rounded-xl border px-4 font-bold" /></div>
        </div>
        <Pills label="المزاد" value={auction} onChange={setAuction} options={[['COPART', 'Copart'], ['IAAI', 'IAAI']]} />
        <hr />
        <Step n={2} title="مكان السيارة في أمريكا" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="c-st" className="mb-1.5 block text-sm font-bold text-brand-navy">الولاية</label>
            <select id="c-st" dir="ltr" value={state} onChange={(e) => { setState(e.target.value); setYardIndex(states.find((s) => s.code === e.target.value)?.yards[0] ?? 0); }} className="h-12 w-full rounded-xl border bg-white px-3">
              {states.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code}) — {s.yards.length}</option>)}
            </select></div>
          <div><label htmlFor="c-yd" className="mb-1.5 block text-sm font-bold text-brand-navy">ساحة Copart</label>
            <select id="c-yd" dir="ltr" value={yi} onChange={(e) => setYardIndex(Number(e.target.value))} className="h-12 w-full rounded-xl border bg-white px-3">
              {stateYards.map((i) => { const y = pricing.yards[i]!; return <option key={i} value={i}>{y.name}{y.towUsd === null ? ' · السعر قريب' : ` · $${formatNumber(y.towUsd, 0)}`}</option>; })}
            </select></div>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl bg-slate-50 p-4 text-sm">
          <span className="flex items-center gap-2"><Truck className="h-4 w-4 text-brand-blue" aria-hidden /> السحب للمستودع: <b className="num">{q.yard.towUsd === null ? 'السعر قريب' : usd(q.yard.towUsd)}</b></span>
          <span className="flex items-center gap-2"><Ship className="h-4 w-4 text-brand-blue" aria-hidden /> تطلع من مستودع: <b>{q.warehouse.nameAr}</b></span>
        </div>
        <hr />
        <Step n={3} title="الشحن لين ميناء الخمس" />
        <Pills label="طريقة التحميل في حاوية 40 قدم" value={load} onChange={setLoad} options={[[4, 'رباعي — 4 سيارات'], [3, 'ثلاثي — 3 سيارات']]} />
        <p className="text-sm text-slate-600">رباعي: 4 سيارات في الحاوية، للسيدان والسيارات الصغيرة والمتوسطة. ثلاثي: 3 سيارات، للـ SUV الكبيرة والبيك أب. سعر سيارتك هو نصيبها من الحاوية.</p>
      </div>

      <div className="min-w-0 flex-[1_1_340px] space-y-4">
        <div className="overflow-hidden rounded-2xl border bg-white" aria-live="polite">
          <div className="bg-brand-navy px-6 py-4 text-white"><p className="text-sm text-slate-300">ملخص التكلفة</p><p className="font-bold">{auction === 'COPART' ? 'Copart' : 'IAAI'} · {q.yard.name}, {q.yard.state} · {load === 4 ? 'رباعي' : 'ثلاثي'}</p></div>
          <div className="px-6 pb-5 pt-2">
            {rows.map(([l, v], i) => (
              <div key={l}>
                <div className="flex justify-between gap-3 border-b py-3 text-[15px]"><span className="text-slate-600">{l}</span><span className="num font-bold">{v === null && i === 2 ? 'حسب الساحة' : usd(v)}</span></div>
                {i === 1 && q.feeLines.length > 0 && (
                  <div className="my-1 space-y-1 rounded-lg bg-slate-50 px-3 py-2 text-[13px] text-slate-600">
                    {q.feeLines.map((f) => <div key={f.key} className="flex justify-between"><span>{f.labelAr}</span><span className="num">{usd(f.usd)}</span></div>)}
                    <p className="text-xs">{q.feeSourceAr}</p>
                  </div>
                )}
              </div>
            ))}
            {q.pending && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">{q.pending === 'IAAI_YARD' ? 'رسوم IAAI محسوبة، لكن سعر السحب من ساحات IAAI مش في قائمتنا. ابعتلنا رقم اللوت ونكملولك الحساب.' : 'سعر السحب من الساحة هذي مازال ما وصلناش. ابعتلنا رقم اللوت ونحسبوهالك.'}</p>}
            <div className="flex justify-between pt-4 text-xl font-extrabold text-brand-navy"><span>الإجمالي</span><span className="num">{usd(q.totalUsd)}</span></div>
            <div className="mt-2 flex items-center justify-between rounded-xl bg-amber-50 px-4 py-3"><span className="font-bold">بالدينار الليبي</span><span className="num text-xl font-extrabold">{q.totalLyd ? `${formatNumber(q.totalLyd, 0)} د.ل` : '—'}</span></div>
            <p className="mt-2 text-xs text-slate-500">سعر الصرف: 1$ = {formatNumber(lydPerUsd, 2)} د.ل</p>
          </div>
        </div>
        <div className="flex gap-2 rounded-2xl bg-brand-blue/5 p-4 text-[13px] text-brand-navy">
          <AlertTriangle className="h-4 w-4 flex-none" aria-hidden />
          <p>أسعار السحب والشحن من قائمة أسعار {formatDate(pricing.listDate)}. رسوم IAAI من جدولها الرسمي للمشترين بدون رخصة، ورسوم Copart من حاسبة auctionfeescalculator.com. الحساب على مزايدة مباشرة. رسوم التخزين ورسوم EH&amp;S في IAAI مش داخلة، والجمارك والإجراءات في ليبيا مش داخلة.</p>
        </div>
        <div className="rounded-2xl border bg-white p-5">
          <h3 className="mb-3 font-bold text-brand-navy">ابعتلنا الطلب ونردولك</h3>
          <RequestForm narrow kind="CALCULATOR" submitLabel="ابعت الطلب" payload={() => ({ auction, bidUsd: q.bidUsd, lot: lot || null, yard: `${q.yard.name}, ${q.yard.state}`, warehouse: q.warehouse.nameAr, load, totalUsd: q.totalUsd, totalLyd: q.totalLyd })} />
        </div>
      </div>
    </div>
  );
}
