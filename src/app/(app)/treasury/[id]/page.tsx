import { requireActorPage } from '@/lib/session';
import { cashBook } from '@/services/treasury.service';
import { PageHeader, Card, CardContent } from '@/ui/components/card';
import { Money } from '@/ui/components/money-display';
import { formatDate } from '@/domain/dates';
import { DateRangeFilter as BookFilter } from '@/ui/components/date-range-filter';

export default async function CashBookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const actor = await requireActorPage();
  const { id } = await params;
  const sp = await searchParams;
  const book = await cashBook(actor, id, sp.from, sp.to);
  const cur = book.account.currency;
  return (
    <div className="space-y-4">
      <PageHeader title={`دفتر ${book.account.nameAr}`} description={`العملة: ${cur === 'USD' ? 'دولار' : 'دينار'}`} />
      <BookFilter />
      <Card><CardContent className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted"><tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">القيد</th><th className="p-2 text-start">البيان</th><th className="p-2 text-end">وارد</th><th className="p-2 text-end">صادر</th><th className="p-2 text-end">الرصيد</th></tr></thead>
          <tbody>
            <tr className="border-t bg-slate-50"><td className="p-2" colSpan={5}>الرصيد الافتتاحي</td><td className="p-2 text-end"><Money value={book.opening} currency={cur} /></td></tr>
            {book.rows.map((r) => (
              <tr key={r.id} className={`border-t ${r.kind === 'REVERSAL' ? 'text-muted-foreground' : ''}`}>
                <td className="num p-2">{formatDate(r.date)}</td><td className="num p-2">{r.entryNo}</td><td className="p-2">{r.description}</td>
                <td className="p-2 text-end">{r.in && <Money value={r.in} currency={cur} />}</td><td className="p-2 text-end">{r.out && <Money value={r.out} currency={cur} />}</td>
                <td className="p-2 text-end font-semibold"><Money value={r.balance} currency={cur} /></td>
              </tr>
            ))}
            <tr className="border-t bg-slate-50 font-bold"><td className="p-2" colSpan={5}>الرصيد الختامي</td><td className="p-2 text-end"><Money value={book.closing} currency={cur} /></td></tr>
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}
