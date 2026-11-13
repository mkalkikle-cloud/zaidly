import { requireActorPage } from '@/lib/session';
import { getCustomer } from '@/services/customers.service';
import { plain } from '@/lib/json';
import { CustomerDetail } from './customer-detail';

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActorPage();
  const { id } = await params;
  return <CustomerDetail data={plain(await getCustomer(actor, id))} />;
}
