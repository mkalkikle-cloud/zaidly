'use client';
import { useState } from 'react';
import { CarFront, ChartLine, ExternalLink, FileSearch, Search, ShieldCheck, TriangleAlert, Wallet } from 'lucide-react';
import { RequestForm } from '@/ui/site/request-form';

const MAKES: Array<[string, string]> = [['All', 'كل الماركات'], ['Toyota', 'تويوتا'], ['Hyundai', 'هيونداي'], ['Kia', 'كيا'], ['Nissan', 'نيسان'], ['Honda', 'هوندا'], ['Ford', 'فورد'], ['Lexus', 'لكزس'], ['Chevrolet', 'شفروليه']];
const YEAR_MAX = new Date().getFullYear() + 1;
const YEARS = Array.from({ length: YEAR_MAX - 1949 }, (_, i) => YEAR_MAX - i);
const TYPES: Array<[string, string]> = [['SEDAN', 'سيدان'], ['SUV', 'SUV'], ['PICKUP', 'بيك أب'], ['FAMILY7', 'عائلية 7 ركاب']];
const USES: Array<[string, string]> = [['OWN', 'استعمال شخصي'], ['TRADE', 'للبيع والتجارة'], ['WORK', 'للخدمة والعمل']];

function bidCarsUrl(make: string, from: number, to: number) {
  const q = new URLSearchParams({ 'search-type': 'filters', status: 'All', type: 'Automobile', make, model: 'All', 'year-from': String(Math.min(from, to)), 'year-to': String(Math.max(from, to)), 'auction-type': 'All' });
  return `https://bid.cars/en/search/results?${q.toString()}`;
}

function Pills({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold text-brand-navy">{label}</legend>
      <div className="flex flex-wrap gap-2">{options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${value === v ? 'border-2 border-brand-blue bg-brand-blue/10 font-bold text-brand-blue-dark' : 'border bg-white'}`}>{l}</button>)}</div>
    </fieldset>
  );
}

export function FindCarClient() {
  const [make, setMake] = useState('Toyota');
  const [from, setFrom] = useState(1900);
  const [to, setTo] = useState(YEAR_MAX);
  const [type, setType] = useState('SUV');
  const [use, setUse] = useState('OWN');
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [yearFrom, setYearFrom] = useState('');
  const makeAr = MAKES.find((m) => m[0] === make)?.[1] ?? make;
  const allYears = from <= 1900 && to >= YEAR_MAX;
  const label = `${makeAr} · ${allYears ? 'كل السنوات' : from <= 1900 ? `لين ${to}` : to >= YEAR_MAX ? `من ${from}` : `${Math.min(from, to)}–${Math.max(from, to)}`}`;
  return (
    <div className="mt-6 space-y-8">
      <section className="space-y-5 rounded-2xl border-2 border-brand-blue bg-white p-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-brand-blue text-white"><Search className="h-6 w-6" aria-hidden /></span>
          <div><h2 className="text-xl font-extrabold text-brand-navy">دوّر بنفسك في مزادات أمريكا</h2><p className="text-sm text-slate-600">سيارات مزاد Copart ومزاد IAAI كلها في مكان واحد عن طريق <b className="num text-slate-900">bid.cars</b> — تتفتح في صفحة جديدة</p></div>
        </div>
        <Pills label="الماركة" value={make} options={MAKES} onChange={setMake} />
        <div className="flex flex-wrap items-end gap-4">
          <div><label htmlFor="f-from" className="mb-1.5 block text-sm font-bold text-brand-navy">من سنة</label><select id="f-from" value={from} onChange={(e) => setFrom(Number(e.target.value))} className="h-12 min-w-36 rounded-xl border bg-white px-3"><option value={1900}>كل السنوات</option>{YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
          <div><label htmlFor="f-to" className="mb-1.5 block text-sm font-bold text-brand-navy">لين سنة</label><select id="f-to" value={to} onChange={(e) => setTo(Number(e.target.value))} className="h-12 min-w-36 rounded-xl border bg-white px-3"><option value={YEAR_MAX}>كل السنوات</option>{YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
          <a href={bidCarsUrl(make, from, to)} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-navy px-6 font-bold text-white"><ExternalLink className="h-5 w-5" aria-hidden /> دوّر: {label}</a>
        </div>
        <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-4 text-[15px]"><ShieldCheck className="h-5 w-5 flex-none" aria-hidden /> لقيت سيارة عجبتك؟ ابعتلنا رقم اللوت تحت، ونردولك بالتكلفة لين طرابلس ورأي الخبير فيها.</p>
      </section>

      <section className="flex flex-wrap items-start gap-6">
        <div className="min-w-0 flex-[999_1_560px] space-y-5 rounded-2xl border bg-white p-6">
          <div><h2 className="text-xl font-extrabold text-brand-navy">ولا خلي فريقنا يدورلك</h2><p className="text-sm text-slate-600">قول ميزانيتك وشن تبي، ونبعتولك خيارات مختارة مع رأي الخبير</p></div>
          <div>
            <label htmlFor="f-budget" className="mb-1.5 block text-sm font-bold text-brand-navy">ميزانيتك لين طرابلس</label>
            <div className="flex flex-wrap gap-2">
              <input id="f-budget" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d,]/g, ''))} placeholder="اكتب ميزانيتك" className="num h-12 min-w-0 flex-[1_1_220px] rounded-xl border px-4 font-bold" />
              {[['USD', 'دولار $'], ['LYD', 'دينار د.ل']].map(([c, l]) => <button key={c} type="button" aria-pressed={currency === c} onClick={() => setCurrency(c!)} className={`min-h-12 rounded-xl px-4 text-sm font-semibold ${currency === c ? 'border-2 border-brand-blue bg-brand-blue/10 text-brand-blue-dark' : 'border'}`}>{l}</button>)}
            </div>
            <p className="mt-1.5 text-sm text-slate-500">حط المبلغ اللي يناسبك، ونختارولك على قده</p>
          </div>
          <Pills label="نوع السيارة" value={type} options={TYPES} onChange={setType} />
          <Pills label="شن غرضك منها" value={use} options={USES} onChange={setUse} />
          <div><label htmlFor="f-year" className="mb-1.5 block text-sm font-bold text-brand-navy">من سنة</label><select id="f-year" value={yearFrom} onChange={(e) => setYearFrom(e.target.value)} className="h-12 min-w-40 rounded-xl border bg-white px-3"><option value="">أي سنة</option>{YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
          <RequestForm kind="FIND_CAR" messageLabel="رقم اللوت، ماركات تفضلها، أو أي حاجة ثانية (مثلاً: أوتوماتيك، لون فاتح)" payload={() => ({ budget: budget || null, currency, type: TYPES.find((t) => t[0] === type)?.[1], use: USES.find((u) => u[0] === use)?.[1], yearFrom: yearFrom || null })} />
        </div>
        <aside className="min-w-0 flex-[1_1_340px] rounded-2xl bg-brand-navy p-6 text-white">
          <h2 className="text-lg font-bold">كيف نقيموا السيارة</h2>
          <p className="mt-1 text-sm text-slate-300">رأي الخبير يوصلك مع كل سيارة نقترحوها، ونقولولك بصراحة لو ما تستاهلش حتى لو رخيصة.</p>
          <ul className="mt-4 space-y-3 text-sm">
            {[[CarFront, 'سهولة الصيانة في ليبيا'], [ChartLine, 'الطلب في السوق وإعادة البيع'], [TriangleAlert, 'نوع الضرر وتكلفة إصلاحه'], [FileSearch, 'تاريخ السيارة ونوع التايتل'], [Wallet, 'التكلفة الكاملة مقارنة بسعرها في ليبيا']].map(([I, t]) => { const Icon = I as typeof CarFront; return <li key={t as string} className="flex items-center gap-2.5"><span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-brand-yellow"><Icon className="h-5 w-5" aria-hidden /></span>{t as string}</li>; })}
          </ul>
        </aside>
      </section>
    </div>
  );
}
