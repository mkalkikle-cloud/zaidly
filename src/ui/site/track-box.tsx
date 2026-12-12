'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { api, ApiError } from '@/ui/lib/api-client';

/** Quick tracking lookup (VIN + last 4 digits of the registered phone), same rules as /track (D-24). */
export function TrackBox() {
  const router = useRouter();
  const [vin, setVin] = useState('');
  const [last4, setLast4] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 text-slate-900 shadow-xl"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        setError(null);
        try {
          const r = await api<{ token: string }>('POST', '/api/track/lookup', { vin, last4 });
          router.push(`/track/${r.token}`);
        } catch (err) {
          setError(err instanceof ApiError ? err.message : 'تعذر البحث.');
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="min-w-0 flex-[2_1_260px]">
        <label htmlFor="tb-vin" className="mb-1.5 block text-sm font-bold text-brand-navy">تتبع شحنتك — رقم الشاصي (VIN)</label>
        <input id="tb-vin" dir="ltr" maxLength={17} value={vin} onChange={(e) => setVin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} className="num h-12 w-full rounded-xl border bg-slate-50 px-4 uppercase" />
      </div>
      <div className="min-w-0 flex-[1_1_160px]">
        <label htmlFor="tb-l4" className="mb-1.5 block text-sm font-bold text-brand-navy">آخر 4 أرقام من هاتفك</label>
        <input id="tb-l4" dir="ltr" inputMode="numeric" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))} className="num h-12 w-full rounded-xl border bg-slate-50 px-4" />
      </div>
      <button type="submit" disabled={pending || vin.length !== 17 || last4.length !== 4} className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-navy px-6 font-bold text-white disabled:opacity-50"><Search className="h-5 w-5" aria-hidden /> تتبع</button>
      {error && <p role="alert" className="w-full text-sm font-semibold text-red-700">{error}</p>}
    </form>
  );
}
