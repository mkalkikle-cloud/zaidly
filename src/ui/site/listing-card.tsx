import { CheckCircle2, AlertTriangle, XCircle, Ship, Clock } from 'lucide-react';
import type { PublicListing } from '@/services/website.service';
import { formatNumber } from '@/domain/money';
import { formatDate } from '@/domain/dates';

const VERDICT = {
  GOOD: { label: 'رأي الخبير: تصلح للسوق الليبي', cls: 'bg-green-50 text-green-800', Icon: CheckCircle2 },
  CAUTION: { label: 'رأي الخبير: تبي انتباه', cls: 'bg-amber-50 text-amber-900', Icon: AlertTriangle },
  BAD: { label: 'رأي الخبير: ما ننصحوش بيها', cls: 'bg-red-50 text-red-800', Icon: XCircle },
} as const;

export function ListingCard({ l, compact, action }: { l: PublicListing; compact?: boolean; action?: React.ReactNode }) {
  const v = l.verdict ? VERDICT[l.verdict] : null;
  const title = [l.make, l.model].filter(Boolean).join(' ') || 'سيارة';
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border bg-white">
      {l.photoIds[0] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/public/listings/${l.id}/photo/${l.photoIds[0]}?size=thumb`} alt={`${title} ${l.year}`} className="aspect-[16/10] w-full object-cover" loading="lazy" />
      ) : (
        <div className="flex aspect-[16/10] w-full items-center justify-center bg-slate-100 text-sm text-slate-500">الصور قريب</div>
      )}
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <span className={`inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${l.group === 'IN_LIBYA' ? 'bg-green-50 text-green-800' : 'bg-brand-blue/10 text-brand-blue-dark'}`}>
          {l.group === 'IN_LIBYA' ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <Ship className="h-3.5 w-3.5" aria-hidden />}{l.stageAr}
        </span>
        <h3 className="text-lg font-bold text-brand-navy">{title} <span className="num">{l.year}</span></h3>
        {l.group === 'ON_THE_WAY' && <p className="flex items-center gap-1.5 text-sm text-slate-600"><Clock className="h-4 w-4" aria-hidden /> الوصول المتوقع للخمس: {l.eta && l.daysRemaining !== null && l.daysRemaining >= 0 ? `${formatDate(l.eta)} (بعد ${l.daysRemaining} يوم تقريباً)` : 'قريب'}</p>}
        {!compact && (l.damage || l.auction) && <p className="text-sm text-slate-600">{[l.auction && `المزاد: ${l.auction}`, l.damage && `الضرر: ${l.damage}`].filter(Boolean).join(' · ')}</p>}
        {v && <div className="flex flex-col gap-1"><span className={`inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${v.cls}`}><v.Icon className="h-3.5 w-3.5" aria-hidden />{v.label}</span>{!compact && l.expertNote && <p className="text-sm">{l.expertNote}</p>}</div>}
        {!compact && l.note && <p className="text-sm text-slate-700">{l.note}</p>}
        <div className="mt-auto flex items-center justify-between gap-3 border-t pt-3">
          <div><p className="text-xs text-slate-500">السعر لين طرابلس</p><p className="num text-right text-2xl font-extrabold text-brand-blue">{l.priceUsd ? `$${formatNumber(l.priceUsd, 0)}` : '—'}</p></div>
          {action}
        </div>
      </div>
    </article>
  );
}
