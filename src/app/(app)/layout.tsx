import { redirect } from 'next/navigation';
import { requireActorPage } from '@/lib/session';
import { isSetupDone } from '@/services/auth.service';
import { ActorProvider } from '@/ui/lib/actor-context';
import { AppShell } from '@/ui/shell/app-shell';
import { toClientActor } from '@/services/client-actor';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!(await isSetupDone())) redirect('/setup');
  const actor = await requireActorPage();
  return (
    <ActorProvider actor={toClientActor(actor)}>
      <AppShell>{children}</AppShell>
    </ActorProvider>
  );
}
