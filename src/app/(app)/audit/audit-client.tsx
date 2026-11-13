'use client';
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { PageHeader } from '@/ui/components/card';
import { DataTable } from '@/ui/components/data-table';
import { Button } from '@/ui/components/button';
import { Input, Select } from '@/ui/components/input';
import { Dialog } from '@/ui/components/dialog';
import { DateInput } from '@/ui/components/date-input';
import { formatDateTime } from '@/domain/dates';
import { MODULES, MODULE_LABEL_AR } from '@/domain/permissions';

interface Row { id: string; at: string; username: string | null; roleCode: string | null; action: string; module: string; entityType: string | null; entityId: string | null; descriptionAr: string; diff: unknown; before: unknown; after: unknown; ip: string | null; userAgent: string | null }

export function AuditClient({ data, users }: { data: { items: Row[]; total: number; page: number; pageSize: number }; users: Array<{ id: string; fullName: string }> }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [f, setF] = useState({ userId: sp.get('userId') ?? '', module: sp.get('module') ?? '', action: sp.get('action') ?? '', q: sp.get('q') ?? '', from: sp.get('from'), to: sp.get('to'), entityId: sp.get('entityId') ?? '' });
  const [detail, setDetail] = useState<Row | null>(null);
  const apply = () => {
    const p = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
    router.push(`${pathname}?${p.toString()}`);
  };
  const exportUrl = `/api/audit?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v) as Array<[string, string]>), format: 'xlsx' }).toString()}`;
  return (
    <div>
      <PageHeader title="سجل العمليات" description="كل عملية في النظام: من، ماذا، متى، ومن أي جهاز. السجل غير قابل للتعديل أو الحذف."
        actions={<Button variant="outline" asChild><a href={exportUrl}>تصدير Excel</a></Button>} />
      <div className="mb-3 grid gap-2 md:grid-cols-4 lg:grid-cols-7">
        <Select options={users.map((u) => ({ value: u.id, label: u.fullName }))} placeholder="كل المستخدمين" value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })} />
        <Select options={MODULES.map((m) => ({ value: m, label: MODULE_LABEL_AR[m] }))} placeholder="كل الوحدات" value={f.module} onChange={(e) => setF({ ...f, module: e.target.value })} />
        <Select placeholder="كل العمليات" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} options={[
          ['CREATE', 'إضافة'], ['UPDATE', 'تعديل'], ['DELETE', 'حذف'], ['RESTORE', 'استرجاع'], ['PURGE', 'حذف نهائي'], ['LOGIN', 'دخول'], ['LOGIN_FAILED', 'دخول فاشل'], ['LOGOUT', 'خروج'],
          ['STATUS_CHANGE', 'تغيير حالة'], ['DATE_CHANGE', 'تغيير تاريخ'], ['PERMISSION_CHANGE', 'تغيير صلاحيات'], ['EXPORT', 'تصدير'], ['PRINT', 'طباعة'], ['BACKUP', 'نسخ احتياطي'],
          ['RESTORE_BACKUP', 'استرجاع نسخة'], ['TRACKING_LINK', 'رابط تتبع'], ['APPROVE', 'اعتماد'], ['WAIVE', 'إعفاء'], ['OVERRIDE', 'تجاوز'],
        ].map(([value, label]) => ({ value: value!, label: label! }))} />
        <DateInput value={f.from} onChange={(v) => setF({ ...f, from: v })} />
        <DateInput value={f.to} onChange={(v) => setF({ ...f, to: v })} />
        <Input placeholder="بحث في الوصف" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && apply()} />
        <Button onClick={apply}>تطبيق</Button>
      </div>
      <DataTable id="audit" rows={data.items} rowKey={(r) => r.id} total={data.total} page={data.page} pageSize={data.pageSize} onRowClick={setDetail}
        columns={[
          { key: 'at', header: 'التاريخ والوقت', cell: (r) => <span className="num">{formatDateTime(new Date(r.at))}</span> },
          { key: 'user', header: 'المستخدم', cell: (r) => r.username ?? 'النظام' },
          { key: 'action', header: 'العملية', cell: (r) => r.action },
          { key: 'module', header: 'الوحدة', cell: (r) => MODULE_LABEL_AR[r.module as keyof typeof MODULE_LABEL_AR] ?? r.module },
          { key: 'desc', header: 'الوصف', cell: (r) => <span className="whitespace-normal">{r.descriptionAr}</span> },
          { key: 'ip', header: 'IP', cell: (r) => <span className="num">{r.ip ?? '—'}</span> },
          { key: 'entity', header: 'السجل', cell: (r) => r.entityId ? <button className="text-primary underline" onClick={(e) => { e.stopPropagation(); router.push(`${pathname}?entityId=${r.entityId}`); }}>السجل الكامل</button> : '—' },
        ]} />
      <Dialog wide open={!!detail} onOpenChange={(o) => !o && setDetail(null)} title="تفاصيل العملية">
        {detail && (
          <div className="space-y-2 text-sm">
            <p>{detail.descriptionAr}</p>
            <p className="text-xs text-muted-foreground">الجهاز: {detail.userAgent ?? '—'}</p>
            {detail.diff ? (
              <table className="w-full border text-xs">
                <thead className="bg-muted"><tr><th className="p-1 text-start">الحقل</th><th className="p-1 text-start">قبل</th><th className="p-1 text-start">بعد</th></tr></thead>
                <tbody>
                  {Object.entries(detail.diff as Record<string, { from: unknown; to: unknown }>).map(([k, v]) => (
                    <tr key={k} className="border-t"><td className="p-1 font-semibold">{k}</td><td className="num p-1 text-red-700">{JSON.stringify(v.from)}</td><td className="num p-1 text-emerald-700">{JSON.stringify(v.to)}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="text-muted-foreground">لا توجد تغييرات حقول مسجلة.</p>}
          </div>
        )}
      </Dialog>
    </div>
  );
}
