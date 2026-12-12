import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentPortalSession } from '@/lib/portal-session';
import { portalOverview } from '@/services/portal.service';
import { plain } from '@/lib/json';
import { PortalClient } from './portal-client';

export const metadata: Metadata = { title: 'حسابي', robots: { index: false } };

export default async function PortalPage() {
  const s = await currentPortalSession();
  if (!s) redirect('/portal/login');
  return <PortalClient data={plain(await portalOverview(s))} />;
}
