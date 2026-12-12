'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogIn } from 'lucide-react';
import { api, ApiError } from '@/ui/lib/api-client';

export function PortalLoginForm() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form className="mt-5 space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setPending(true);
      setError(null);
      try {
        await api('POST', '/api/portal/login', { phone, password });
        router.replace('/portal');
        router.refresh();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'تعذر الدخول.');
      } finally {
        setPending(false);
      }
    }}>
      <div><label htmlFor="p-phone" className="mb-1.5 block text-sm font-bold text-brand-navy">رقم الهاتف</label><input id="p-phone" required dir="ltr" type="tel" inputMode="tel" autoComplete="username" placeholder="09XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} className="num h-12 w-full rounded-xl border px-4" /></div>
      <div><label htmlFor="p-pass" className="mb-1.5 block text-sm font-bold text-brand-navy">كلمة السر</label><input id="p-pass" required dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 w-full rounded-xl border px-4" /></div>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      <button type="submit" disabled={pending} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-blue font-bold text-white disabled:opacity-60"><LogIn className="h-5 w-5" aria-hidden /> {pending ? 'جاري الدخول…' : 'دخول'}</button>
    </form>
  );
}
