import { requireActorPage } from '@/lib/session';
import { requirePermission } from '@/services/actor';
import { ReportsClient } from './reports-client';

export default async function ReportsPage() {
  const actor = await requireActorPage();
  requirePermission(actor, 'REPORTS', 'view');
  return <ReportsClient />;
}
