'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Field, Input } from '@/ui/components/input';
import { api, ApiError } from '@/ui/lib/api-client';

export function SetupForm() {
  const router = useRouter();
  const [f, setF] = useState({ fullName: '', username: '', password: '', confirm: '' });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const mismatch = f.confirm.length > 0 && f.password !== f.confirm;
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (mismatch) return;
      setPending(true);
      setError(null);
      try {
        await api('POST', '/api/auth/setup', { fullName: f.fullName, username: f.username, password: f.password });
        router.replace('/dashboard');
        router.refresh();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'تعذر الإعداد.');
      } finally {
        setPending(false);
      }
    }}>
      <h1 className="text-lg font-bold">معالج الإعداد الأول</h1>
      <p className="text-sm text-muted-foreground">أنشئ حساب المدير العام (المالك). هذا الحساب وحده يستطيع إنشاء المدراء وإيقافهم. تظهر هذه الصفحة مرة واحدة فقط.</p>
      <Field label="الاسم الكامل" required><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
      <Field label="اسم المستخدم (بالإنجليزية)" required hint="3–32 حرفاً لاتينياً أو أرقاماً"><Input dir="ltr" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
      <Field label="كلمة المرور" required hint="10 أحرف على الأقل، تحتوي حروفاً وأرقاماً"><Input type="password" dir="ltr" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
      <Field label="تأكيد كلمة المرور" required error={mismatch ? 'كلمتا المرور غير متطابقتين' : undefined}><Input type="password" dir="ltr" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
      {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm font-semibold text-red-700">{error}</p>}
      <Button type="submit" className="w-full" loading={pending} disabled={!f.fullName || !f.username || !f.password || mismatch}>إنشاء الحساب والبدء</Button>
    </form>
  );
}
