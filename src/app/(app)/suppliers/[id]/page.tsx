import { requireActorPage } from '@/lib/session';
import { supplierStatement } from '@/services/suppliers.service';
import { plain } from '@/lib/json';
import { SupplierDetail } from './supplier-detail';

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const actor = await requireActorPage();
  const { id } = await params;
  const sp = await searchParams;
  return <SupplierDetail st={plain(await supplierStatement(actor, id, sp.from, sp.to))} />;
}
