'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { PageHeader } from '@/ui/components/card';
import { ConfirmDialog } from '@/ui/components/dialog';
import { DataTable } from '@/ui/components/data-table';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { formatDateTime } from '@/domain/dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
export function BinClient({ rows }: { rows: R[] }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit();
  const [purge, setPurge] = useState<R | null>(null);
  return (
    <div>
      <PageHeader title="سلة المحذوفات" description="السجلات المحذوفة لا تظهر في أي شاشة أو إجمالي وقيودها معكوسة. الاسترجاع يعيد ترحيلها. الحذف النهائي لا رجعة فيه (اللقطة تبقى في سجل العمليات)." />
      <DataTable id="bin" rows={rows} rowKey={(r) => r.id} columns={[
        { key: 'at', header: 'تاريخ الحذف', cell: (r) => <span className="num">{formatDateTime(new Date(r.deletedAt))}</span> },
        { key: 'title', header: 'السجل', cell: (r) => r.titleAr },
        { key: 'by', header: 'حذفه', cell: (r) => r.deletedBy },
        { key: 'reason', header: 'السبب', cell: (r) => <span className="whitespace-normal">{r.reason}</span> },
        { key: 'act', header: '', cell: (r) => <div className="flex gap-1">
          {actor.isAdmin && <Button size="sm" loading={pending} onClick={async () => { if (await submit('POST', '/api/recycle-bin', { op: 'restore', binId: r.id }, { success: 'تم الاسترجاع وإعادة الترحيل' })) router.refresh(); }}>استرجاع</Button>}
          {actor.cap('delete.permanent') && <Button size="sm" variant="destructive" onClick={() => setPurge(r)}>حذف نهائي</Button>}
        </div> },
      ]} />
      <ConfirmDialog open={!!purge} onOpenChange={(v) => !v && setPurge(null)} destructive typedConfirmation="حذف نهائي" title="حذف نهائي" confirmLabel="حذف نهائي" loading={pending}
        message={`سيُحذف «${purge?.titleAr}» نهائياً من قاعدة البيانات. لا يمكن التراجع.`}
        onConfirm={async () => { if (purge && (await submit('POST', '/api/recycle-bin', { op: 'purge', binId: purge.id, confirmation: 'حذف نهائي' }, { success: 'تم الحذف النهائي' }))) { setPurge(null); router.refresh(); } }} />
    </div>
  );
}
