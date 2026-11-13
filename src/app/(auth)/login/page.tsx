import { redirect } from 'next/navigation';
import { isSetupDone } from '@/services/auth.service';
import { Suspense } from 'react';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';
export default async function LoginPage() {
  if (!(await isSetupDone())) redirect('/setup');
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
