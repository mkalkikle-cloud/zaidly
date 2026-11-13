'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, PageHeader } from '@/ui/components/card';
import { DataTable } from '@/ui/components/data-table';
import { Select } from '@/ui/components/input';
import { Money } from '@/ui/components/money-display';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { formatDate } from '@/domain/dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
const ST: Record<string, ['green' | 'amber' | 'red', string]> = { APPROVED: ['green', 'معتمد'], PENDING: ['amber', 'بانتظار الاعتماد'], REJECTED: ['red', 'مرفوض'] };
export function DiscountsClient({ rows, status }: { rows: R[]; status: string }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const decide = async (id: string, approve: boolean) => {
    const note = approve ? null : prompt('سبب الرفض؟');
    if (await submit('POST', `/api/discounts/${id}`, { approve, note }, { success: approve ? 'تم الاعتماد' : 'تم الرفض' })) router.refresh();
  };
  return (
    <div>
      <PageHeader title="الخصومات" description="الخصومات فوق حد صلاحية الموظف تنتظر اعتماد المدير ولا تؤثر على أي إجمالي قبل الاعتماد." />
      <Select className="mb-3 max-w-xs" placeholder="كل الحالات" value={status} onChange={(e) => router.push(`/discounts${e.target.value ? `?status=${e.target.value}` : ''}`)} options={Object.entries(ST).map(([v, [, l]]) => ({ value: v, label: l }))} />
      <DataTable id="discounts" rows={rows} rowKey={(r) => r.id} columns={[
        { key: 'date', header: 'التاريخ', cell: (r) => <span className="num">{formatDate(r.businessDate.slice(0, 10))}</span> },
        { key: 'order', header: 'الطلبية', cell: (r) => <Link className="num text-primary" href={`/orders/${r.order.id}`}>{r.order.orderNo}</Link> },
        { key: 'cust', header: 'العميل', cell: (r) => r.order.customer?.name ?? '—' },
        { key: 'price', header: 'سعر البيع', align: 'end', cell: (r) => <Money value={r.order.salePrice} currency={r.order.dealCurrency} /> },
        { key: 'amt', header: 'الخصم', align: 'end', cell: (r) => <Money value={r.amount} currency={r.order.dealCurrency} /> },
        { key: 'reason', header: 'السبب', cell: (r) => <span className="whitespace-normal">{r.reason}</span> },
        { key: 'st', header: 'الحالة', cell: (r) => <Badge tone={ST[r.status]![0]}>{ST[r.status]![1]}</Badge> },
        { key: 'act', header: '', cell: (r) => r.status === 'PENDING' && actor.can('DISCOUNTS', 'approve') ? <div className="flex gap-1"><Button size="sm" loading={pending} onClick={() => decide(r.id, true)}>اعتماد</Button><Button size="sm" variant="outline" onClick={() => decide(r.id, false)}>رفض</Button></div> : null },
      ]} />
    </div>
  );
}
