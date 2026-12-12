import { requireActorPage } from '@/lib/session';
import { listWebRequests } from '@/services/website.service';
import { plain } from '@/lib/json';
import { RequestsClient } from './requests-client';

export default async function WebRequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  const status = (['NEW', 'CONTACTED', 'CLOSED'] as const).find((s) => s === sp.status);
  const kind = (['CALCULATOR', 'FIND_CAR', 'LISTING', 'CONTACT'] as const).find((k) => k === sp.kind);
  return <RequestsClient data={plain(await listWebRequests(actor, { status: status ?? (sp.status === 'ALL' ? undefined : 'NEW'), kind, q: sp.q }))} status={status ?? (sp.status === 'ALL' ? 'ALL' : 'NEW')} />;
}
