import { requireActorPage } from '@/lib/session';
import { listBin } from '@/services/recycle-bin.service';
import { plain } from '@/lib/json';
import { prisma } from '@/lib/db';
import { BinClient } from './bin-client';

export default async function RecycleBinPage() {
  const actor = await requireActorPage();
  const rows = await listBin(actor);
  const users = new Map((await prisma.user.findMany({ select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]));
  return <BinClient rows={plain(rows.map((r) => ({ ...r, deletedBy: users.get(r.deletedById) ?? '' })))} />;
}
