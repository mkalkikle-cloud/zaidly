import { requireActorPage } from '@/lib/session';
import { listCustomers } from '@/services/customers.service';
import { plain } from '@/lib/json';
import { CustomersClient } from './customers-client';

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  const data = await listCustomers(actor, { q: sp.q, page: sp.page ? Number(sp.page) : 1, sort: sp.sort, dir: sp.dir === 'desc' ? 'desc' : 'asc' });
  return <CustomersClient data={plain(data)} />;
}
