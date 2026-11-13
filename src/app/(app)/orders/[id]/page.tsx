import { requireActorPage } from '@/lib/session';
import { getOrder } from '@/services/orders.service';
import { plain } from '@/lib/json';
import { prisma } from '@/lib/db';
import { OrderDetail } from './order-detail';

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActorPage();
  const { id } = await params;
  const o = await getOrder(actor, id);
  const ids = [o.auctionId, o.makeId, o.damageTypeId, o.portOfArrivalId, o.container?.portOfLoadingId].filter((x): x is string => !!x);
  const labels = await prisma.lookupItem.findMany({ where: { id: { in: ids } }, select: { id: true, labelAr: true } });
  return <OrderDetail o={plain(o)} labels={Object.fromEntries(labels.map((l) => [l.id, l.labelAr]))} />;
}
