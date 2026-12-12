import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentPortalSession } from '@/lib/portal-session';
import { PortalLoginForm } from './login-form';

export const metadata: Metadata = { title: 'الدخول لحسابي', robots: { index: false } };

export default async function PortalLoginPage() {
  if (await currentPortalSession()) redirect('/portal');
  return (
    <div className="mx-auto max-w-md px-4 pt-12">
      <div className="rounded-2xl border bg-white p-6">
        <h1 className="text-2xl font-extrabold text-brand-navy">الدخول لحسابي</h1>
        <p className="mt-1 text-sm text-slate-600">ادخل برقم هاتفك وكلمة السر اللي عطاك إياها المكتب. ما عندكش كلمة سر؟ كلمنا ونفعلولك الحساب.</p>
        <PortalLoginForm />
      </div>
    </div>
  );
}
