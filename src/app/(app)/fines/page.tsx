import { requireActorPage } from '@/lib/session';
import { listFines, auctionLateFeeRisk } from '@/services/fines.service';
import { plain } from '@/lib/json';
import { FinesClient } from './fines-client';

export default async function FinesPage({ searchParams }: { searchParams: Promise<{ status?: 'PENDING' | 'PAID' | 'WAIVED' }> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  const [rows, risk] = await Promise.all([listFines(actor, { status: sp.status }), auctionLateFeeRisk()]);
  return <FinesClient rows={plain(rows)} risk={plain(risk)} status={sp.status ?? ''} />;
}
