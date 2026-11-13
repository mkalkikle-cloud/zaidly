'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Field, Input } from '@/ui/components/input';
import { api, ApiError } from '@/ui/lib/api-client';

function TwoFactorForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setPending(true);
      setError(null);
      try {
        await api('POST', '/api/auth/2fa', { code });
        const n = sp.get('next');
        router.replace(n && n.startsWith('/') && !n.startsWith('//') ? n : '/dashboard');
        router.refresh();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'تعذر التحقق.');
        if (err instanceof ApiError && err.status === 401 && err.code === 'UNAUTHENTICATED') router.replace('/login');
      } finally {
        setPending(false);
      }
    }}>
      <h1 className="text-lg font-bold">التحقق الثنائي</h1>
      <p className="text-sm text-muted-foreground">أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة على هاتفك.</p>
      <Field label="رمز التحقق" required><Input inputMode="numeric" dir="ltr" className="num text-center text-lg tracking-widest" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} autoFocus /></Field>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      <Button type="submit" className="w-full" loading={pending} disabled={code.length < 6}>تحقق</Button>
    </form>
  );
}

export default function TwoFactorPage() {
  return (
    <Suspense>
      <TwoFactorForm />
    </Suspense>
  );
}
