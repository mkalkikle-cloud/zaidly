'use client';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Field, Input } from '@/ui/components/input';
import { api, ApiError } from '@/ui/lib/api-client';

export function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const next = sp.get('next');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setPending(true);
      setError(null);
      try {
        const r = await api<{ needs2fa: boolean; mustChangePassword: boolean }>('POST', '/api/auth/login', { username, password });
        router.replace(r.needs2fa ? `/login/2fa?next=${encodeURIComponent(safeNext)}` : r.mustChangePassword ? '/change-password' : safeNext);
        router.refresh();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'تعذر تسجيل الدخول.');
      } finally {
        setPending(false);
      }
    }}>
      <h1 className="text-lg font-bold">تسجيل الدخول</h1>
      <Field label="اسم المستخدم" required><Input autoComplete="username" dir="ltr" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></Field>
      <Field label="كلمة المرور" required><Input type="password" autoComplete="current-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm font-semibold text-red-700">{error}</p>}
      <Button type="submit" className="w-full" loading={pending} disabled={!username || !password}>دخول</Button>
    </form>
  );
}
