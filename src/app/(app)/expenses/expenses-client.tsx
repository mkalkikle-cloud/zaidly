'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { PageHeader, Stat } from '@/ui/components/card';
import { DataTable } from '@/ui/components/data-table';
import { Dialog } from '@/ui/components/dialog';
import { Field, Input, Select } from '@/ui/components/input';
import { DateInput } from '@/ui/components/date-input';
import { DateRangeFilter } from '@/ui/components/date-range-filter';
import { MoneyWithCurrency, type Cur } from '@/ui/components/money';
import { Money } from '@/ui/components/money-display';
import { DeleteEntityButton } from '@/ui/forms/delete-entity';
import { useActor } from '@/ui/lib/actor-context';
import { useLookups, opts } from '@/ui/lib/lookups';
import { useDraft, useSubmit } from '@/ui/lib/hooks';
import { formatDate, todayTripoli } from '@/domain/dates';
import { toast } from 'sonner';
import { shrinkImage } from '@/ui/lib/shrink-image';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export function ExpensesClient({ data }: { data: { rows: R[]; total: number; page: number; pageSize: number; totalUsd: string; totalLyd: string } }) {
  const actor = useActor();
  const router = useRouter();
  const sp = useSearchParams();
  const lk = useLookups();
  const { submit, pending, fieldErrors } = useSubmit();
  const [open, setOpen] = useState(false);
  const [f, setF, clear] = useDraft('expense-new', { businessDate: todayTripoli() as string | null, categoryId: '', description: '', amount: '', currency: 'LYD' as Cur, exchangeRate: '', cashAccountId: '', notes: '', attachmentId: null as string | null });
  useEffect(() => { if (lk && !f.exchangeRate) setF({ exchangeRate: lk.todayRate }); }, [lk, f.exchangeRate, setF]);
  const cats = Object.fromEntries((lk?.expenseCategories ?? []).map((c) => [c.id, c.labelAr]));
  const boxes = Object.fromEntries((lk?.cashAccounts ?? []).map((c) => [c.id, c.nameAr]));
  return (
    <div className="space-y-4">
      <PageHeader title="المصاريف العامة" description="مصاريف التشغيل غير المرتبطة بسيارة (إيجار، رواتب، تسويق…). تُرحّل تلقائياً للحسابات."
        actions={<>
          {actor.can('EXPENSES', 'export') && <Button variant="outline" asChild><a href={`/api/export/expenses?format=xlsx&${sp.toString()}`}>Excel</a></Button>}
          {actor.can('EXPENSES', 'create') && <Button onClick={() => setOpen(true)}>+ مصروف</Button>}
        </>} />
      <DateRangeFilter />
      <div className="grid gap-3 sm:grid-cols-2"><Stat label="الإجمالي (دولار)" value={<Money value={data.totalUsd} currency="USD" />} /><Stat label="الإجمالي (دينار بأسعار يوم كل مصروف)" value={<Money value={data.totalLyd} currency="LYD" />} /></div>
      <DataTable id="expenses" rows={data.rows} rowKey={(r) => r.id} total={data.total} page={data.page} pageSize={data.pageSize} columns={[
        { key: 'date', header: 'التاريخ', cell: (r) => <span className="num">{formatDate(r.businessDate.slice(0, 10))}</span> },
        { key: 'cat', header: 'البند', cell: (r) => cats[r.categoryId] ?? '' },
        { key: 'desc', header: 'الوصف', cell: (r) => <span className="whitespace-normal">{r.description}</span> },
        { key: 'amt', header: 'المبلغ', align: 'end', cell: (r) => <Money value={r.amount} currency={r.currency} /> },
        { key: 'usd', header: 'بالدولار', align: 'end', cell: (r) => <Money value={r.amountUsd} currency="USD" /> },
        { key: 'box', header: 'الخزينة', cell: (r) => boxes[r.cashAccountId] ?? '' },
        { key: 'att', header: 'مرفق', cell: (r) => r.attachmentId ? <a className="text-primary underline" target="_blank" rel="noreferrer" href={`/api/files/${r.attachmentId}`}>عرض</a> : '—' },
        { key: 'del', header: '', cell: (r) => actor.can('EXPENSES', 'delete') ? <DeleteEntityButton size="sm" entityType="Expense" entityId={r.id} label="المصروف" onDone={() => router.refresh()} /> : null },
      ]} />
      <Dialog wide open={open} onOpenChange={setOpen} title="مصروف جديد"
        footer={<Button loading={pending} onClick={async () => { if (await submit('POST', '/api/expenses', { ...f, exchangeRate: f.exchangeRate || null, notes: f.notes || null }, { success: 'تم الحفظ والترحيل' })) { clear(); setOpen(false); router.refresh(); } }}>حفظ</Button>}>
        {lk && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="التاريخ"><DateInput value={f.businessDate} onChange={(d) => setF({ businessDate: d })} /></Field>
          <Field label="البند" required error={fieldErrors.categoryId}><Select placeholder="اختر" value={f.categoryId} onChange={(e) => setF({ categoryId: e.target.value })} options={opts(lk.expenseCategories)} /></Field>
          <Field label="الوصف" required className="sm:col-span-2" error={fieldErrors.description}><Input value={f.description} onChange={(e) => setF({ description: e.target.value })} /></Field>
          <Field label="المبلغ" className="sm:col-span-2"><MoneyWithCurrency amount={f.amount} currency={f.currency} rate={f.exchangeRate} canEditRate={actor.field('rate.edit')} onChange={(p) => setF({ ...(p.amount !== undefined ? { amount: p.amount } : {}), ...(p.currency ? { currency: p.currency, cashAccountId: '' } : {}), ...(p.rate !== undefined ? { exchangeRate: p.rate } : {}) })} /></Field>
          <Field label="دُفع من" required error={fieldErrors.cashAccountId}><Select placeholder="اختر" value={f.cashAccountId} onChange={(e) => setF({ cashAccountId: e.target.value })} options={lk.cashAccounts.filter((c) => c.currency === f.currency).map((c) => ({ value: c.id, label: c.nameAr }))} /></Field>
          <Field label="صورة الإيصال"><input type="file" accept="image/*,application/pdf" capture="environment" onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const fd = new FormData();
            fd.append('file', await shrinkImage(file));
            const res = await fetch('/api/files/upload', { method: 'POST', body: fd });
            const j = await res.json();
            if (!res.ok) toast.error(j.error?.message ?? 'فشل الرفع'); else setF({ attachmentId: j.data.id });
          }} /></Field>
          <Field label="ملاحظات" className="sm:col-span-2"><Input value={f.notes} onChange={(e) => setF({ notes: e.target.value })} /></Field>
        </div>}
      </Dialog>
    </div>
  );
}
