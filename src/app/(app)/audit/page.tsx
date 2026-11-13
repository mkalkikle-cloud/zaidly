import { requireActorPage } from '@/lib/session';
import { searchAudit } from '@/services/audit-query.service';
import { plain } from '@/lib/json';
import { prisma } from '@/lib/db';
import { AuditClient } from './audit-client';

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  const r = await searchAudit(actor, { ...sp, page: sp.page ? Number(sp.page) : 1 });
  const users = await prisma.user.findMany({ select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } });
  return <AuditClient data={plain(r)} users={users} />;
}
