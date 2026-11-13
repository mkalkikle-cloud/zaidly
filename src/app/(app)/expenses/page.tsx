import { requireActorPage } from '@/lib/session';
import { listExpenses } from '@/services/expenses.service';
import { plain } from '@/lib/json';
import { ExpensesClient } from './expenses-client';

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActorPage();
  const sp = await searchParams;
  return <ExpensesClient data={plain(await listExpenses(actor, { from: sp.from, to: sp.to, categoryId: sp.categoryId, q: sp.q, page: sp.page ? Number(sp.page) : 1 }))} />;
}
