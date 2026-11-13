import { requireActorPage } from '@/lib/session';
import { listPayments } from '@/services/payments.service';
import { plain } from '@/lib/json';
import { PaymentsClient } from './payments-client';

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  return <PaymentsClient data={plain(await listPayments(actor, { q: sp.q, from: sp.from, to: sp.to, page: sp.page ? Number(sp.page) : 1 }))} />;
}
