'use client';
import { useRouter } from 'next/navigation';
import { PageHeader, Card, CardContent } from '@/ui/components/card';
import { OrderForm } from '@/ui/forms/order-form';

export default function NewOrderPage() {
  const router = useRouter();
  return (
    <div>
      <PageHeader title="طلبية / سيارة جديدة" description="رقم الطلبية يُنشأ تلقائياً بالصيغة FC-السنة-الرقم. يُحفظ ما تكتبه تلقائياً حتى لو انقطع الاتصال." />
      <Card><CardContent className="p-4">
        <OrderForm onSaved={(r) => { if (r.warning) alert(r.warning); router.push(`/orders/${r.order.id}`); }} />
      </CardContent></Card>
    </div>
  );
}
