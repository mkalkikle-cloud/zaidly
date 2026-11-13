import { redirect } from 'next/navigation';
import { isSetupDone } from '@/services/auth.service';
import { SetupForm } from './setup-form';

export const dynamic = 'force-dynamic';
export default async function SetupPage() {
  if (await isSetupDone()) redirect('/login');
  return <SetupForm />;
}
