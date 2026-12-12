'use client';
import { useMemo, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import type { PublicListing } from '@/services/website.service';
import { ListingCard } from '@/ui/site/listing-card';
import { RequestForm } from '@/ui/site/request-form';

type Tab = 'ALL' | 'ON_THE_WAY' | 'IN_LIBYA';
type Sort = 'NEW' | 'PRICE_ASC' | 'PRICE_DESC' | 'ETA';

export function MarketClient({ listings }: { listings: PublicListing[] }) {
  const [tab, setTab] = useState<Tab>('ALL');
  const [make, setMake] = useState('');
  const [sort, setSort] = useState<Sort>('NEW');
  const [reserve, setReserve] = useState<PublicListing | null>(null);
  const makes = useMemo(() => [...new Set(listings.map((l) => l.make).filter((m): m is string => !!m))].sort(), [listings]);
  const shown = useMemo(() => {
    const r = listings.filter((l) => (tab === 'ALL' || l.group === tab) && (!make || l.make === make));
    const price = (l: PublicListing) => (l.priceUsd ? Number(l.priceUsd) : Infinity);
    if (sort === 'PRICE_ASC') r.sort((a, b) => price(a) - price(b));
    if (sort === 'PRICE_DESC') r.sort((a, b) => (b.priceUsd ? Number(b.priceUsd) : -1) - (a.priceUsd ? Number(a.priceUsd) : -1));
    if (sort === 'ETA') r.sort((a, b) => (a.daysRemaining ?? 9999) - (b.daysRemaining ?? 9999));
    return r;
  }, [listings, tab, make, sort]);
  const count = (t: Tab) => listings.filter((l) => t === 'ALL' || l.group === t).length;
  const tabs: Array<[Tab, string]> = [['ALL', 'الكل'], ['ON_THE_WAY', 'في الطريق'], ['IN_LIBYA', 'وصلت ليبيا']];
  return (
    <>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 rounded-2xl border bg-white p-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="حالة السيارة">
          {tabs.map(([t, l]) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-11 rounded-full px-5 text-sm font-semibold ${tab === t ? 'bg-brand-navy font-bold text-white' : 'border bg-white text-slate-800'}`}>{l} · <span className="num">{count(t)}</span></button>)}
        </div>
        <div className="flex flex-wrap gap-3">
          <div><label htmlFor="m-make" className="mb-1 block text-xs font-bold text-brand-navy">الماركة</label><select id="m-make" value={make} onChange={(e) => setMake(e.target.value)} className="h-11 min-w-36 rounded-xl border bg-white px-3 text-sm"><option value="">الكل</option>{makes.map((m) => <option key={m}>{m}</option>)}</select></div>
          <div><label htmlFor="m-sort" className="mb-1 block text-xs font-bold text-brand-navy">الترتيب</label><select id="m-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-11 min-w-36 rounded-xl border bg-white px-3 text-sm"><option value="NEW">الأحدث</option><option value="PRICE_ASC">السعر: من الأقل</option><option value="PRICE_DESC">السعر: من الأعلى</option><option value="ETA">الأقرب وصولاً</option></select></div>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="mt-6 rounded-2xl border bg-white p-8 text-center text-slate-600">ما فيش سيارات معروضة بهالاختيار توا. ابعتلنا على واتساب ولا جرب «دورلي على سيارة».</p>
      ) : (
        <div className="mt-5 grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr))]">
          {shown.map((l) => <ListingCard key={l.id} l={l} action={<button type="button" onClick={() => setReserve(l)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-yellow px-4 text-sm font-bold text-slate-900"><MessageCircle className="h-4 w-4" aria-hidden /> احجزها</button>} />)}
        </div>
      )}
      {reserve && (
        <div role="dialog" aria-modal="true" aria-labelledby="reserve-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={(e) => e.target === e.currentTarget && setReserve(null)}>
          <div className="relative w-full max-w-lg rounded-2xl bg-white p-6">
            <button type="button" aria-label="إغلاق" onClick={() => setReserve(null)} className="absolute left-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-slate-100"><X className="h-5 w-5" aria-hidden /></button>
            <h2 id="reserve-title" className="mb-1 text-xl font-extrabold text-brand-navy">حجز {[reserve.make, reserve.model].filter(Boolean).join(' ')} <span className="num">{reserve.year}</span></h2>
            <p className="mb-4 text-sm text-slate-600">خلي اسمك ورقمك ونتواصلوا معاك على واتساب نكملوا الحجز.</p>
            <RequestForm kind="LISTING" orderId={reserve.id} submitLabel="ابعت طلب الحجز" payload={() => ({ car: `${[reserve.make, reserve.model].filter(Boolean).join(' ')} ${reserve.year}`, priceUsd: reserve.priceUsd })} />
          </div>
        </div>
      )}
    </>
  );
}
