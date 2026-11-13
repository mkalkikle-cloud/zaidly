'use client';
import { Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Money, Hidden } from '../components/money-display';
import { formatDate } from '@/domain/dates';
import { formatPercent } from '@/domain/money';
import type { OrderView } from './types';

function Row({ code, label, value, strong }: { code: string; label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between border-b py-1.5 text-sm ${strong ? 'font-bold' : ''}`}>
      <span><span className="num ml-2 inline-block w-7 rounded bg-muted text-center text-xs">{code}</span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export function FormulaPanel({ o }: { o: OrderView }) {
  const cost = o.vTotalCost !== null;
  const bal = o.salePrice !== null;
  const usd = (v: string | null) => (v === null ? <Hidden /> : <Money value={v} currency="USD" />);
  const deal = (v: string | null) => (v === null ? <Hidden /> : <Money value={v} currency={o.dealCurrency} />);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {cost && (
        <Card>
          <CardHeader><CardTitle>التكلفة (بالدولار)</CardTitle></CardHeader>
          <CardContent>
            <Row code="K" label="سعر المزايدة" value={usd(o.kBid)} />
            <Row code="L" label="رسوم المزاد" value={usd(o.lAuctionFees)} />
            <Row code="M" label="سحب داخلي أمريكا" value={usd(o.mUsTowing)} />
            <Row code="N" label="إجمالي تكلفة أمريكا" value={usd(o.nUsTotal)} strong />
            <Row code="P" label="حصة الشحن البحري" value={usd(o.pOceanShare)} />
            <Row code="Q" label="قيمة CIF" value={usd(o.qCif)} strong />
            <Row code="R" label={`الجمارك والرسوم ${o.customsMode === 'ACTUAL' ? '(فعلية)' : `(تقديرية ${o.customsRateSnapshot ? formatPercent(o.customsRateSnapshot) : ''})`}`} value={usd(o.rCustoms)} />
            <Row code="S" label="ميناء وتخليص" value={usd(o.sPort)} />
            <Row code="T" label="نقل محلي" value={usd(o.tLocal)} />
            <Row code="U" label="إصلاح / صيانة" value={usd(o.uRepair)} />
            <Row code="+" label="غرامات على الشركة" value={usd(o.companyFinesUsd)} />
            <Row code="V" label="إجمالي التكلفة" value={usd(o.vTotalCost)} strong />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>البيع والتحصيل ({o.dealCurrency === 'USD' ? 'دولار' : 'دينار'})</CardTitle></CardHeader>
        <CardContent>
          <Row code="W" label="سعر البيع" value={deal(o.salePrice)} />
          {bal && Number(o.discountsTotal) > 0 && <Row code="−" label="خصومات معتمدة" value={deal(o.discountsTotal)} />}
          <Row code="W'" label="صافي سعر البيع" value={deal(o.wNet)} strong />
          {o.xProfitUsd !== null && <Row code="X" label="الربح $" value={<Money value={o.xProfitUsd} currency="USD" />} strong />}
          {o.yMargin !== null && <Row code="Y" label="هامش الربح" value={<span className="num">{formatPercent(o.yMargin)}</span>} />}
          {bal && Number(o.customerFines) > 0 && <Row code="+" label="غرامات على العميل" value={deal(o.customerFines)} />}
          <Row code="AB" label="المدفوع من العميل" value={deal(o.abPaid)} />
          <Row code="AC" label="المتبقي على العميل" value={deal(o.acRemaining)} strong />
          <Row code="AD" label="آخر موعد دفع للمزاد" value={<span className="num">{formatDate(o.adAuctionDeadline?.slice(0, 10))}</span>} />
          {bal && <p className="mt-2 text-xs text-muted-foreground">حالة البيع: {o.saleStatus === 'CONFIRMED' ? `مؤكد بتاريخ ${formatDate(o.saleBusinessDate?.slice(0, 10))}` : 'غير مؤكد بعد'}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
