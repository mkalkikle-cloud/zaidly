import { requireActorPage } from '@/lib/session';
import { listDiscounts } from '@/services/discounts.service';
import { plain } from '@/lib/json';
import { DiscountsClient } from './discounts-client';

export default async function DiscountsPage({ searchParams }: { searchParams: Promise<{ status?: 'PENDING' | 'APPROVED' | 'REJECTED' }> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  return <DiscountsClient rows={plain(await listDiscounts(actor, { status: sp.status }))} status={sp.status ?? ''} />;
}
