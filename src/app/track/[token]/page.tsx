import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { Phone, MessageCircle, MapPin, Ship, Calendar } from 'lucide-react';
import { publicTracking, rateLimit } from '@/services/tracking.service';
import { formatDate, formatDateTime } from '@/domain/dates';
import { formatMoney, type Currency } from '@/domain/money';
import { TrackGallery } from './gallery';
import { toWhatsAppNumber } from '@/domain/phone';

export const dynamic = 'force-dynamic';

export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  try {
    await rateLimit(`track-view:${ip ?? 'x'}`, 60, 60);
  } catch {
    return <main className="p-6 text-center">محاولات كثيرة. حاول بعد دقيقة.</main>;
  }
  const t = await publicTracking(token, { ip, userAgent: h.get('user-agent') });
  if (!t) notFound();
  const cur = t.money?.currency as Currency | undefined;
  return (
    <main className="brand-bg mx-auto min-h-screen max-w-lg space-y-3 p-3 pb-10">
      <header className="flex items-center justify-between gap-3 rounded-xl border-b-4 border-brand-yellow bg-brand-blue p-4 text-white">
        <div><p className="text-lg font-bold">{t.customerName ? `مرحباً ${t.customerName}` : 'تتبع السيارة'}</p><p className="text-sm opacity-90">{t.contact.nameAr}</p></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-ar-white.png" alt={t.contact.nameAr} className="h-14 w-auto" />
      </header>
      <TrackGallery token={t.token} photos={t.photos} />
      <section className="rounded-xl bg-white p-4 shadow-sm">
        <p className="text-xl font-bold">{[t.car.make, t.car.model].filter(Boolean).join(' ')} <span className="num">{t.car.year}</span></p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div><p className="text-xs text-slate-500">رقم الشاصي</p><p className="num font-semibold">{t.car.vin}</p></div>
          <div><p className="text-xs text-slate-500">رقم اللوت</p><p className="num font-semibold">{t.car.lotNo}</p></div>
          <div><p className="text-xs text-slate-500">المزاد</p><p className="font-semibold">{t.car.auction ?? '—'}</p></div>
          <div><p className="text-xs text-slate-500">ميناء التحميل ← الوصول</p><p className="font-semibold">{t.ports.loading ?? '—'} ← {t.ports.arrival ?? '—'}</p></div>
        </div>
      </section>
      <section className="rounded-xl bg-white p-4 shadow-sm">
        <p className="text-xs text-slate-500">الحالة الحالية</p>
        <p className="text-lg font-bold text-brand-blue">{t.status.nameAr}</p>
        {t.status.location && <p className="flex items-center gap-1 text-sm"><MapPin className="h-4 w-4" />{t.status.location}</p>}
        {t.stages.length > 0 && (
          <ol className="mt-4 flex items-start justify-between">
            {t.stages.map((s) => (
              <li key={s.key} className="flex flex-1 flex-col items-center text-center">
                <span className={`h-4 w-4 rounded-full border-2 ${s.done ? 'border-emerald-600 bg-emerald-600' : s.current ? 'border-brand-blue bg-brand-blue ring-4 ring-brand-yellow/60' : 'border-slate-300 bg-white'}`} />
                <span className={`mt-1 text-[10px] leading-tight ${s.current ? 'font-bold text-brand-blue' : 'text-slate-600'}`}>{s.labelAr}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
      {t.container && (
        <section className="rounded-xl bg-white p-4 text-sm shadow-sm">
          <p className="mb-2 flex items-center gap-1 font-bold"><Ship className="h-4 w-4" />الشحن</p>
          <div className="grid grid-cols-2 gap-2">
            <div><p className="text-xs text-slate-500">رقم الحاوية</p><p className="num font-semibold">{t.container.number}</p></div>
            <div><p className="text-xs text-slate-500">خط الملاحة</p><p className="font-semibold">{t.container.shippingLine ?? '—'}</p></div>
            <div><p className="text-xs text-slate-500">المغادرة ETD</p><p className="num">{formatDate(t.container.etd)}</p></div>
            <div><p className="text-xs text-slate-500">الوصول المتوقع ETA</p><p className="num">{formatDate(t.container.eta)}</p></div>
          </div>
          {t.container.daysRemaining !== null && t.container.daysRemaining >= 0 && <p className="mt-2 flex items-center gap-1 rounded bg-amber-50 p-2 font-semibold text-amber-900"><Calendar className="h-4 w-4" />متبقٍ على الوصول <span className="num">{t.container.daysRemaining}</span> يوم</p>}
        </section>
      )}
      {t.money && cur && (t.money.total || t.money.paid || t.money.remaining) && (
        <section className="rounded-xl bg-white p-4 text-sm shadow-sm">
          <p className="mb-2 font-bold">الحساب</p>
          <div className="space-y-1">
            {t.money.total && <p className="flex justify-between"><span>إجمالي السعر</span><span className="num font-semibold">{formatMoney(t.money.total, cur)}</span></p>}
            {t.money.fines && <p className="flex justify-between"><span>منها غرامات</span><span className="num">{formatMoney(t.money.fines, cur)}</span></p>}
            {t.money.paid && <p className="flex justify-between"><span>المدفوع</span><span className="num">{formatMoney(t.money.paid, cur)}</span></p>}
            {t.money.remaining && <p className="flex justify-between border-t pt-1 text-base font-bold text-red-800"><span>المتبقي</span><span className="num">{formatMoney(t.money.remaining, cur)}</span></p>}
            {t.money.approxOther && <p className="text-left text-xs text-slate-500">≈ <span className="num">{formatMoney(t.money.approxOther.remaining, t.money.approxOther.currency as Currency)}</span> (تقريبي بسعر اليوم)</p>}
          </div>
        </section>
      )}
      {t.timeline.length > 0 && (
        <section className="rounded-xl bg-white p-4 text-sm shadow-sm">
          <p className="mb-2 font-bold">مراحل السيارة</p>
          <ol className="relative space-y-3 border-r-2 border-slate-200 pr-4">
            {[...t.timeline].reverse().map((s, i) => (
              <li key={i} className="relative">
                <span className={`absolute -right-[23px] top-1 h-3 w-3 rounded-full ${i === 0 ? 'bg-brand-blue' : 'bg-slate-400'}`} />
                <p className="font-semibold">{s.nameAr}</p>
                <p className="num text-xs text-slate-500">{formatDateTime(new Date(s.at))}</p>
                {s.location && <p className="text-xs">{s.location}</p>}
                {s.note && <p className="text-xs text-slate-600">{s.note}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="grid grid-cols-2 gap-2">
        {t.contact.phones[0] && <a href={`tel:${t.contact.phones[0]}`} className="flex items-center justify-center gap-2 rounded-xl bg-brand-blue p-3 font-semibold text-white"><Phone className="h-5 w-5" />اتصل بنا</a>}
        {t.contact.whatsapp && <a href={`https://wa.me/${toWhatsAppNumber(t.contact.whatsapp)}?text=${encodeURIComponent(`استفسار عن سيارتي VIN ${t.car.vin}`)}`} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 p-3 font-semibold text-white"><MessageCircle className="h-5 w-5" />واتساب</a>}
      </section>
    </main>
  );
}
