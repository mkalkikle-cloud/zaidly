'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Field, Input } from '@/ui/components/input';
import { api, ApiError } from '@/ui/lib/api-client';

export default function ChangePasswordPage() {
  const router = useRouter();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const mismatch = f.confirm.length > 0 && f.next !== f.confirm;
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setPending(true);
      setError(null);
      try {
        await api('POST', '/api/auth/password', { current: f.current, next: f.next });
        router.replace('/dashboard');
        router.refresh();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'تعذر تغيير كلمة المرور.');
      } finally {
        setPending(false);
      }
    }}>
      <h1 className="text-lg font-bold">تغيير كلمة المرور</h1>
      <p className="text-sm text-muted-foreground">يجب تغيير كلمة المرور المؤقتة قبل المتابعة.</p>
      <Field label="كلمة المرور الحالية" required><Input type="password" dir="ltr" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
      <Field label="كلمة المرور الجديدة" required hint="10 أحرف على الأقل، حروف وأرقام"><Input type="password" dir="ltr" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
      <Field label="تأكيدها" required error={mismatch ? 'غير متطابقة' : undefined}><Input type="password" dir="ltr" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      <Button type="submit" className="w-full" loading={pending} disabled={!f.current || !f.next || mismatch}>حفظ</Button>
    </form>
  );
}
