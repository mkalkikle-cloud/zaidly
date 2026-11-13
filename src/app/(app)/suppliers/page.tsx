import { requireActorPage } from '@/lib/session';
import { listSuppliers } from '@/services/suppliers.service';
import { plain } from '@/lib/json';
import { SuppliersClient } from './suppliers-client';

export default async function SuppliersPage() {
  const actor = await requireActorPage();
  return <SuppliersClient rows={plain(await listSuppliers(actor))} />;
}
