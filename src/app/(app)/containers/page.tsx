import { requireActorPage } from '@/lib/session';
import { listContainers } from '@/services/containers.service';
import { plain } from '@/lib/json';
import { prisma } from '@/lib/db';
import { ContainersClient } from './containers-client';

export default async function ContainersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  const data = await listContainers(actor, { q: sp.q, statusId: sp.statusId, page: sp.page ? Number(sp.page) : 1, sort: sp.sort, dir: sp.dir === 'asc' ? 'asc' : 'desc' });
  const statuses = await prisma.lookupItem.findMany({ where: { listType: 'CONTAINER_STATUS', deletedAt: null }, orderBy: { sortOrder: 'asc' } });
  const ports = await prisma.lookupItem.findMany({ where: { listType: { in: ['PORT_LOADING', 'PORT_ARRIVAL'] } }, select: { id: true, labelAr: true } });
  return <ContainersClient data={plain(data)} statuses={plain(statuses)} ports={Object.fromEntries(ports.map((p) => [p.id, p.labelAr]))} />;
}
