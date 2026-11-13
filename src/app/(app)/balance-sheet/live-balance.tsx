'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/ui/components/button';
import { Card, CardContent, PageHeader } from '@/ui/components/card';
import { Money } from '@/ui/components/money-display';
import { api } from '@/ui/lib/api-client';
import { formatDateTime } from '@/domain/dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;

function Line({ label, v, bold }: { label: string; v: string; bold?: boolean }) {
  return <div className={`flex justify-between border-t py-2 ${bold ? 'font-bold' : ''}`}><span>{label}</span><Money value={v} currency="USD" /></div>;
}

export function LiveBalance({ initial }: { initial: R }) {
  const [d, setD] = useState(initial);
  const [loading, setLoading] = useState(false);
  const refresh = async () => { setLoading(true); try { setD(await api('GET', '/api/balance-sheet')); } finally { setLoading(false); } };
  useEffect(() => { const t = setInterval(refresh, 60_000); return () => clearInterval(t); }, []);
  return (
    <div className="space-y-4">
      <PageHeader title="الوضع المالي الحي" description={`محدّث: ${formatDateTime(new Date(d.asOf))} · سعر اليوم ${d.rate} · يتحدّث كل دقيقة`} actions={<Button loading={loading} onClick={refresh}>تحديث الآن</Button>} />
      <div className="grid gap-3 md:grid-cols-4">
        {[['صافي المركز المالي', d.netPosition], ['ربح اليوم', d.profitToday], ['ربح الشهر', d.profitMonth], ['ربح السنة', d.profitYear]].map(([l, v]) => <Card key={l}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 text-xl font-bold"><Money value={v} currency="USD" /></p></CardContent></Card>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardContent className="p-4">
          <p className="mb-2 text-lg font-bold">الأصول</p>
          <p className="mt-2 text-sm font-semibold text-muted-foreground">النقدية</p>
          {d.cash.map((c: R) => <div key={c.id} className="flex justify-between border-t py-1.5 text-sm"><span>{c.nameAr}</span><span className="flex gap-3"><Money value={c.native} currency={c.currency} />{c.currency !== 'USD' && <span className="text-muted-foreground"><Money value={c.usd} currency="USD" approx /></span>}</span></div>)}
          <Line label="إجمالي النقدية" v={d.cashTotalUsd} bold />
          <Line label="ذمم العملاء" v={d.receivables} />
          <p className="mt-2 text-sm font-semibold text-muted-foreground">المخزون حسب المرحلة (بالتكلفة)</p>
          {Object.entries(d.inventory).map(([k, v]) => <Line key={k} label={k} v={v as string} />)}
          <Line label="شحن غير موزّع على سيارات" v={d.unallocatedShipping} />
          <Line label="إجمالي المخزون" v={d.inventoryTotal} bold />
          <Line label="دفعات مقدمة للموردين" v={d.supplierAdvances} />
          <Line label="سلف الموظفين" v={d.employeeAdvances} />
          <Line label="إجمالي الأصول" v={d.totalAssets} bold />
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="mb-2 text-lg font-bold">الالتزامات</p>
          <Line label="مستحقات الموردين" v={d.payables} />
          <Line label="جمارك مستحقة (تقديرية)" v={d.accruedCustoms} />
          <Line label="عربون العملاء" v={d.customerDeposits} />
          <Line label="رواتب مستحقة" v={d.salariesPayable} />
          <Line label="إجمالي الالتزامات" v={d.totalLiabilities} bold />
          <div className="mt-6 rounded bg-emerald-50 p-3"><Line label="صافي المركز (الأصول − الالتزامات)" v={d.netPosition} bold /><Line label="حقوق الملكية المسجّلة (رأس مال وأرباح مبقاة)" v={d.equity} /></div>
        </CardContent></Card>
      </div>
    </div>
  );
}
