'use client';
import { useState } from 'react';
import { Button } from '../components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Dialog } from '../components/dialog';
import { Field, Input, Select } from '../components/input';
import { DateInput } from '../components/date-input';
import { MoneyWithCurrency, type Cur } from '../components/money';
import { Money } from '../components/money-display';
import { useActor } from '../lib/actor-context';
import { useLookups, opts } from '../lib/lookups';
import { useSubmit } from '../lib/hooks';
import { formatDate, todayTripoli } from '@/domain/dates';
import type { OrderView } from './types';

export function DomesticSection({ o, onDone }: { o: OrderView; onDone: () => void }) {
  const actor = useActor();
  const lk = useLookups();
  const { submit, pending } = useSubmit();
  const blank = { destinationCityId: '', destinationText: '', carrierName: '', driverName: '', driverPhone: '', costAmount: '', currency: 'LYD' as Cur, exchangeRate: '', payer: 'COMPANY', settlement: 'CASH', supplierId: '', cashAccountId: '', businessDate: todayTripoli() as string | null };
  const [f, setF] = useState<(typeof blank & { id?: string; version?: number }) | null>(null);
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between"><CardTitle>الشحن الداخلي داخل ليبيا</CardTitle>{actor.can('ORDERS', 'edit') && <Button size="sm" onClick={() => setF({ ...blank, exchangeRate: lk?.todayRate ?? '' })}>+ شحنة داخلية</Button>}</CardHeader>
      <CardContent className="space-y-2">
        {o.domesticShipments.map((d: OrderView) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm">
            <div>
              <p className="font-semibold">إلى {d.destinationText ?? '—'} <Badge tone={d.payer === 'COMPANY' ? 'blue' : 'gray'}>{d.payer === 'COMPANY' ? 'على الشركة' : 'يدفعه العميل للناقل'}</Badge></p>
              <p className="text-xs text-muted-foreground"><span className="num">{formatDate(d.businessDate.slice(0, 10))}</span> · {d.carrierName ?? ''} · السائق: {d.driverName ?? '—'} <span className="num">{d.driverPhone ?? ''}</span></p>
            </div>
            {o.costEntries !== null && <Money value={d.costAmount} currency={d.currency} />}
          </div>
        ))}
        {o.domesticShipments.length === 0 && <p className="text-center text-sm text-muted-foreground">لا يوجد شحن داخلي.</p>}
      </CardContent>
      <Dialog wide open={!!f} onOpenChange={(v) => !v && setF(null)} title="شحن داخلي"
        footer={f && <Button loading={pending} onClick={async () => {
          const body = { ...f, destinationCityId: f.destinationCityId || null, destinationText: f.destinationText || (lk?.cities.find((c) => c.id === f.destinationCityId)?.labelAr ?? null), costAmount: f.costAmount || '0', exchangeRate: f.exchangeRate || null, supplierId: f.supplierId || null, cashAccountId: f.cashAccountId || null };
          if (await submit('POST', `/api/orders/${o.id}/domestic`, body, { success: 'تم الحفظ' })) { setF(null); onDone(); }
        }}>حفظ</Button>}>
        {f && lk && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="المدينة"><Select placeholder="اختر" value={f.destinationCityId} onChange={(e) => setF({ ...f, destinationCityId: e.target.value, destinationText: lk.cities.find((c) => c.id === e.target.value)?.labelAr ?? '' })} options={opts(lk.cities)} /></Field>
            <Field label="التاريخ"><DateInput value={f.businessDate} onChange={(d) => setF({ ...f, businessDate: d })} /></Field>
            <Field label="الناقل / الشركة"><Input value={f.carrierName} onChange={(e) => setF({ ...f, carrierName: e.target.value })} /></Field>
            <Field label="اسم السائق"><Input value={f.driverName} onChange={(e) => setF({ ...f, driverName: e.target.value })} /></Field>
            <Field label="هاتف السائق"><Input dir="ltr" value={f.driverPhone} onChange={(e) => setF({ ...f, driverPhone: e.target.value })} /></Field>
            <Field label="من يدفع"><Select value={f.payer} onChange={(e) => setF({ ...f, payer: e.target.value })} options={[{ value: 'COMPANY', label: 'الشركة (تُضاف للتكلفة T)' }, { value: 'CUSTOMER_DIRECT', label: 'العميل يدفع للناقل مباشرة' }]} /></Field>
            {(f.payer === 'COMPANY' ? actor.field('cost.view') : true) && <Field label="التكلفة" className="sm:col-span-2"><MoneyWithCurrency amount={f.costAmount} currency={f.currency} rate={f.exchangeRate} canEditRate={actor.field('rate.edit')} onChange={(p) => setF({ ...f, ...(p.amount !== undefined ? { costAmount: p.amount } : {}), ...(p.currency ? { currency: p.currency } : {}), ...(p.rate !== undefined ? { exchangeRate: p.rate } : {}) })} /></Field>}
            {f.payer === 'COMPANY' && <>
              <Field label="السداد"><Select value={f.settlement} onChange={(e) => setF({ ...f, settlement: e.target.value })} options={[{ value: 'CASH', label: 'من خزينة' }, { value: 'PAYABLE', label: 'دين على الناقل' }]} /></Field>
              {f.settlement === 'CASH' ? <Field label="الخزينة"><Select placeholder="اختر" value={f.cashAccountId} onChange={(e) => setF({ ...f, cashAccountId: e.target.value })} options={lk.cashAccounts.map((c) => ({ value: c.id, label: `${c.nameAr} (${c.currency})` }))} /></Field>
                : <Field label="الناقل (مورد)"><Select placeholder="اختر" value={f.supplierId} onChange={(e) => setF({ ...f, supplierId: e.target.value })} options={opts(lk.suppliers.filter((s) => s.supplierType === 'TRANSPORTER' || s.supplierType === 'OTHER'))} /></Field>}
            </>}
          </div>
        )}
      </Dialog>
    </Card>
  );
}
