'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Field, Input } from '@/ui/components/input';
import { api, ApiError } from '@/ui/lib/api-client';

export default function TrackLookupPage() {
  const router = useRouter();
  const [vin, setVin] = useState('');
  const [last4, setLast4] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <main className="brand-bg mx-auto min-h-screen max-w-md p-4">
      <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border-b-4 border-brand-yellow bg-brand-blue p-5 text-white">
        <div><p className="text-xl font-bold">تتبع سيارتك</p><p className="text-sm opacity-90">من المزاد حتى الاستلام</p></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-ar-white.png" alt="زايدلي" className="h-16 w-auto" />
      </div>
      <form className="space-y-4 rounded-xl bg-white p-5 shadow" onSubmit={async (e) => {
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
      }}>
        <Field label="رقم الشاصي (VIN)" required><Input dir="ltr" className="num uppercase" maxLength={17} value={vin} onChange={(e) => setVin(e.target.value.toUpperCase())} /></Field>
        <Field label="آخر 4 أرقام من رقم هاتفك المسجل لدينا" required><Input dir="ltr" inputMode="numeric" className="num" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))} /></Field>
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        <Button type="submit" className="w-full" loading={pending} disabled={vin.length !== 17 || last4.length !== 4}>عرض حالة السيارة</Button>
      </form>
    </main>
  );
}
