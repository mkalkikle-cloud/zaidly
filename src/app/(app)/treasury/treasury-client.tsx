'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader } from '@/ui/components/card';
import { Dialog } from '@/ui/components/dialog';
import { Field, Input, Select } from '@/ui/components/input';
import { MoneyInput } from '@/ui/components/money';
import { DateInput } from '@/ui/components/date-input';
import { Money } from '@/ui/components/money-display';
import { useActor } from '@/ui/lib/actor-context';
import { useDraft, useSubmit } from '@/ui/lib/hooks';
import { formatDate, todayTripoli } from '@/domain/dates';

interface Acc { id: string; kind: 'BOX' | 'BANK'; nameAr: string; currency: 'USD' | 'LYD'; bankName: string | null; isActive: boolean; balanceNative: string; balanceUsd: string }
interface Tr { id: string; kind: string; fromCashAccountId: string; toCashAccountId: string; businessDate: string; fromAmount: string; toAmount: string; exchangeRate: string; feeAmount: string; notes: string | null }

export function TreasuryClient({ accounts, transfers }: { accounts: Acc[]; transfers: Tr[] }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const [newAcc, setNewAcc] = useState(false);
  const [acc, setAcc] = useState({ kind: 'BANK', nameAr: '', currency: 'USD', bankName: '', iban: '' });
  const [tOpen, setTOpen] = useState(false);
  const [t, setT, clearT] = useDraft('treasury-transfer', { from: '', to: '', date: todayTripoli() as string | null, fromAmount: '', toAmount: '', fee: '', notes: '' });
  const byId = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const from = byId[t.from];
  const to = byId[t.to];
  const isExchange = from && to && from.currency !== to.currency;
  const totalUsd = accounts.reduce((s, a) => s + Number(a.balanceUsd), 0);
  return (
    <div className="space-y-4">
      <PageHeader title="الخزائن والمصارف" description="أرصدة كل خزينة وحساب مصرفي بعملته، التحويل بينها، وصرف العملة مع احتساب فروق الصرف تلقائياً."
        actions={<>
          {actor.can('TREASURY', 'create') && <Button onClick={() => setTOpen(true)}>تحويل / صرف عملة</Button>}
          {actor.isAdmin && <Button variant="outline" onClick={() => setNewAcc(true)}>+ خزينة أو حساب مصرفي</Button>}
        </>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {accounts.map((a) => (
          <Link key={a.id} href={`/treasury/${a.id}`}>
            <Card className={a.isActive ? 'hover:border-primary' : 'opacity-60'}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between"><p className="font-bold">{a.nameAr}</p><Badge tone={a.kind === 'BOX' ? 'amber' : 'blue'}>{a.kind === 'BOX' ? 'خزينة' : 'مصرف'}</Badge></div>
                <p className="mt-2 text-xl font-bold"><Money value={a.balanceNative} currency={a.currency} /></p>
                {a.currency === 'LYD' && <p className="text-xs text-muted-foreground">القيمة الدفترية: <Money value={a.balanceUsd} currency="USD" /></p>}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">إجمالي النقدية (بالقيمة الدفترية بالدولار): <Money value={totalUsd.toFixed(2)} currency="USD" className="font-bold" /></p>
      <Card>
        <CardHeader><CardTitle>آخر التحويلات</CardTitle></CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead className="bg-muted"><tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">النوع</th><th className="p-2 text-start">من</th><th className="p-2 text-start">إلى</th><th className="p-2 text-start">المبلغ</th><th className="p-2 text-start">المستلم</th><th className="p-2 text-start">السعر</th></tr></thead>
            <tbody>{transfers.map((x) => (
              <tr key={x.id} className="border-t">
                <td className="num p-2">{formatDate(x.businessDate.slice(0, 10))}</td>
                <td className="p-2">{x.kind === 'EXCHANGE' ? 'صرف عملة' : 'تحويل'}</td>
                <td className="p-2">{byId[x.fromCashAccountId]?.nameAr}</td>
                <td className="p-2">{byId[x.toCashAccountId]?.nameAr}</td>
                <td className="p-2"><Money value={x.fromAmount} currency={byId[x.fromCashAccountId]?.currency ?? 'USD'} /></td>
                <td className="p-2"><Money value={x.toAmount} currency={byId[x.toCashAccountId]?.currency ?? 'USD'} /></td>
                <td className="num p-2">{x.kind === 'EXCHANGE' ? Number(x.exchangeRate).toFixed(4) : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={tOpen} onOpenChange={setTOpen} title="تحويل بين الخزائن / صرف عملة"
        footer={<Button loading={pending} onClick={async () => {
          const r = await submit('POST', '/api/treasury/transfers', { fromCashAccountId: t.from, toCashAccountId: t.to, businessDate: t.date, fromAmount: t.fromAmount, toAmount: isExchange ? t.toAmount : undefined, feeAmount: t.fee || undefined, notes: t.notes || null }, { success: 'تم الحفظ والترحيل' });
          if (r) { clearT(); setTOpen(false); router.refresh(); }
        }}>حفظ</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="من" required><Select placeholder="اختر" value={t.from} onChange={(e) => setT({ from: e.target.value })} options={accounts.filter((a) => a.isActive).map((a) => ({ value: a.id, label: `${a.nameAr} (${a.balanceNative} ${a.currency})` }))} /></Field>
          <Field label="إلى" required><Select placeholder="اختر" value={t.to} onChange={(e) => setT({ to: e.target.value })} options={accounts.filter((a) => a.isActive && a.id !== t.from).map((a) => ({ value: a.id, label: a.nameAr }))} /></Field>
          <Field label="التاريخ" required><DateInput value={t.date} onChange={(d) => setT({ date: d })} /></Field>
          <Field label={`المبلغ المحوّل${from ? ` (${from.currency})` : ''}`} required><MoneyInput value={t.fromAmount} onChange={(v) => setT({ fromAmount: v })} /></Field>
          {isExchange && <Field label={`المبلغ المستلم (${to!.currency})`} required hint={t.fromAmount && t.toAmount ? `السعر الفعلي: ${(from!.currency === 'USD' ? Number(t.toAmount) / Number(t.fromAmount) : Number(t.fromAmount) / Number(t.toAmount)).toFixed(4)} د.ل/$` : undefined}><MoneyInput value={t.toAmount} onChange={(v) => setT({ toAmount: v })} /></Field>}
          <Field label="عمولة/رسوم (من نفس الخزينة)"><MoneyInput value={t.fee} onChange={(v) => setT({ fee: v })} /></Field>
          <Field label="ملاحظات" className="sm:col-span-2"><Input value={t.notes} onChange={(e) => setT({ notes: e.target.value })} /></Field>
          {isExchange && <p className="text-xs text-muted-foreground sm:col-span-2">يُحتسب ربح أو خسارة فرق العملة تلقائياً مقارنة بالتكلفة المتوسطة للدينار في الخزينة.</p>}
        </div>
      </Dialog>

      <Dialog open={newAcc} onOpenChange={setNewAcc} title="خزينة أو حساب مصرفي جديد"
        footer={<Button loading={pending} onClick={async () => { if (await submit('POST', '/api/treasury/accounts', acc, { success: 'تم الإنشاء' })) { setNewAcc(false); router.refresh(); } }}>إنشاء</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="النوع"><Select value={acc.kind} onChange={(e) => setAcc({ ...acc, kind: e.target.value })} options={[{ value: 'BOX', label: 'خزينة نقدية' }, { value: 'BANK', label: 'حساب مصرفي' }]} /></Field>
          <Field label="العملة"><Select value={acc.currency} onChange={(e) => setAcc({ ...acc, currency: e.target.value })} options={[{ value: 'USD', label: 'دولار' }, { value: 'LYD', label: 'دينار' }]} /></Field>
          <Field label="الاسم" required className="sm:col-span-2"><Input value={acc.nameAr} onChange={(e) => setAcc({ ...acc, nameAr: e.target.value })} /></Field>
          {acc.kind === 'BANK' && <><Field label="اسم المصرف"><Input value={acc.bankName} onChange={(e) => setAcc({ ...acc, bankName: e.target.value })} /></Field>
            <Field label="رقم الحساب / IBAN"><Input dir="ltr" value={acc.iban} onChange={(e) => setAcc({ ...acc, iban: e.target.value })} /></Field></>}
        </div>
      </Dialog>
    </div>
  );
}
