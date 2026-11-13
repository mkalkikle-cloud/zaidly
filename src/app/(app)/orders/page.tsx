import { requireActorPage } from '@/lib/session';
import { listOrders, tabCounts, type OrderFilter } from '@/services/orders-query.service';
import { plain } from '@/lib/json';
import { OrdersClient } from './orders-client';

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  const f: OrderFilter = {
    tab: (sp.tab as OrderFilter['tab']) ?? 'ALL', q: sp.q, customerId: sp.customerId, containerId: sp.containerId, auctionId: sp.auctionId, makeId: sp.makeId,
    modelYear: sp.modelYear ? Number(sp.modelYear) : undefined, portId: sp.portId, from: sp.from, to: sp.to, hasBalance: sp.hasBalance === '1', unpaidFines: sp.unpaidFines === '1',
    overdueAuction: sp.overdueAuction === '1', page: sp.page ? Number(sp.page) : 1, sort: sp.sort, dir: sp.dir === 'asc' ? 'asc' : 'desc',
  };
  const [data, counts] = await Promise.all([listOrders(actor, f), tabCounts(actor, f)]);
  return <OrdersClient data={plain(data)} counts={counts} />;
}
