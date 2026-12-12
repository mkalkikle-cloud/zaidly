import Link from 'next/link';
import { requireActorPage } from '@/lib/session';
import { staffListings } from '@/services/website.service';
import { Badge, Card, CardContent, EmptyState, PageHeader } from '@/ui/components/card';
import { formatNumber } from '@/domain/money';
import { formatDateTime } from '@/domain/dates';

const VERDICT: Record<string, string> = { GOOD: 'تصلح', CAUTION: 'تبي انتباه', BAD: 'ما ننصحوش' };

export default async function WebsiteListingsPage() {
  const actor = await requireActorPage();
  const rows = await staffListings(actor);
  return (
    <div>
      <PageHeader title="سوق السيارات في الموقع" description="السيارات المعروضة للبيع. تعرض سيارة أو توقف عرضها من صفحة الطلبية ← «العرض في سوق الموقع»." />
      {rows.length === 0 ? <EmptyState title="ما فيش سيارات معروضة" description="افتح أي طلبية مخزون ومن قسم «العرض في سوق الموقع» حط السعر وفعّل العرض." /> : (
        <Card><CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b bg-muted text-right"><th scope="col" className="p-3">الطلبية</th><th scope="col" className="p-3">السيارة</th><th scope="col" className="p-3">الحالة</th><th scope="col" className="p-3">السعر لين طرابلس</th><th scope="col" className="p-3">رأي الخبير</th><th scope="col" className="p-3">معروضة من</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <th scope="row" className="p-3 text-right"><Link className="num underline" href={`/orders/${r.id}`}>{r.orderNo}</Link></th>
                  <td className="p-3">{r.modelText ?? ''} <span className="num">{r.modelYear}</span></td>
                  <td className="p-3">{r.status.nameAr} {r.saleStatus !== 'NONE' && <Badge tone="gray">مباعة — مخفية</Badge>}</td>
                  <td className="num p-3">{r.listingPriceUsd ? `$${formatNumber(r.listingPriceUsd.toString(), 0)}` : '—'}</td>
                  <td className="p-3">{r.expertVerdict ? VERDICT[r.expertVerdict] : '—'}</td>
                  <td className="p-3 text-muted-foreground">{formatDateTime(r.listedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>
      )}
    </div>
  );
}
