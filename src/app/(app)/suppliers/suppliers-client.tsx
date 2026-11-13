'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, PageHeader } from '@/ui/components/card';
import { DataTable } from '@/ui/components/data-table';
import { Dialog } from '@/ui/components/dialog';
import { Field, Input, Select } from '@/ui/components/input';
import { Money } from '@/ui/components/money-display';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { invalidateLookups } from '@/ui/lib/lookups';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export const SUPPLIER_TYPES = [['AUCTION', 'مزاد'], ['SHIPPING_LINE', 'خط ملاحة'], ['CLEARANCE_AGENT', 'مخلّص جمركي'], ['TRANSPORTER', 'ناقل / سحب'], ['OTHER', 'أخرى']] as const;
const TL = Object.fromEntries(SUPPLIER_TYPES);
export function SuppliersClient({ rows }: { rows: R[] }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const [f, setF] = useState<{ id?: string; version?: number; supplierType: string; name: string; phone: string; notes: string; defaultCurrency: string } | null>(null);
  return (
    <div>
      <PageHeader title="الموردون" description="المزادات، خطوط الملاحة، المخلّصون، الناقلون — مع أرصدة المستحق لهم." actions={actor.can('SUPPLIERS', 'create') && <Button onClick={() => setF({ supplierType: 'CLEARANCE_AGENT', name: '', phone: '', notes: '', defaultCurrency: 'LYD' })}>+ مورد</Button>} />
      <DataTable id="suppliers" rows={rows} rowKey={(r) => r.id} onRowClick={(r) => router.push(`/suppliers/${r.id}`)} columns={[
        { key: 'type', header: 'النوع', cell: (r) => <Badge>{TL[r.supplierType]}</Badge> },
        { key: 'name', header: 'الاسم', cell: (r) => r.name },
        { key: 'phone', header: 'الهاتف', cell: (r) => <span className="num">{r.phone ?? '—'}</span> },
        { key: 'bal', header: 'المستحق له $', align: 'end', cell: (r) => <Money value={r.balanceUsd} currency="USD" className={Number(r.balanceUsd) > 0 ? 'font-bold text-red-700' : ''} /> },
        { key: 'edit', header: '', cell: (r) => actor.can('SUPPLIERS', 'edit') ? <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setF({ id: r.id, version: r.version, supplierType: r.supplierType, name: r.name, phone: r.phone ?? '', notes: r.notes ?? '', defaultCurrency: r.defaultCurrency }); }}>تعديل</Button> : null },
      ]} />
      <Dialog open={!!f} onOpenChange={(v) => !v && setF(null)} title={f?.id ? 'تعديل مورد' : 'مورد جديد'}
        footer={f && <Button loading={pending} onClick={async () => { const body = { ...f, phone: f.phone || null, notes: f.notes || null }; if (f.id ? await submit('PUT', `/api/suppliers/${f.id}`, body, { success: 'تم الحفظ' }) : await submit('POST', '/api/suppliers', body, { success: 'تمت الإضافة' })) { invalidateLookups(); setF(null); router.refresh(); } }}>حفظ</Button>}>
        {f && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="النوع"><Select value={f.supplierType} onChange={(e) => setF({ ...f, supplierType: e.target.value })} options={SUPPLIER_TYPES.map(([value, label]) => ({ value, label }))} /></Field>
          <Field label="العملة الافتراضية"><Select value={f.defaultCurrency} onChange={(e) => setF({ ...f, defaultCurrency: e.target.value })} options={[{ value: 'USD', label: 'دولار' }, { value: 'LYD', label: 'دينار' }]} /></Field>
          <Field label="الاسم" required className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="الهاتف"><Input dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="ملاحظات"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </div>}
      </Dialog>
    </div>
  );
}
