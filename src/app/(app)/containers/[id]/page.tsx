import { requireActorPage } from '@/lib/session';
import { getContainer } from '@/services/containers.service';
import { plain } from '@/lib/json';
import { prisma } from '@/lib/db';
import { ContainerDetail } from './container-detail';
import { daysUntilArrival } from '@/domain/order-calc';
import { fromDbDate, todayTripoli } from '@/domain/dates';

export default async function ContainerPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActorPage();
  const { id } = await params;
  const c = await getContainer(actor, id);
  const lookups = await prisma.lookupItem.findMany({ where: { id: { in: [c.statusId, c.portOfLoadingId, c.portOfArrivalId].filter((x): x is string => !!x) } }, select: { id: true, labelAr: true } });
  return <ContainerDetail c={plain(c)} labels={Object.fromEntries(lookups.map((l) => [l.id, l.labelAr]))} days={daysUntilArrival(fromDbDate(c.eta), todayTripoli())} />;
}
