'use client';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../components/button';
import { ConfirmDialog } from '../components/dialog';
import { useSubmit } from '../lib/hooks';

/** Soft-delete to the Recycle Bin with a required reason. Accounting is reversed automatically on the server. */
export function DeleteEntityButton({ entityType, entityId, label, onDone, size = 'default' }: { entityType: string; entityId: string; label: string; onDone: () => void; size?: 'default' | 'sm' }) {
  const [open, setOpen] = useState(false);
  const { submit, pending } = useSubmit();
  return (
    <>
      <Button variant="destructive" size={size} onClick={() => setOpen(true)}><Trash2 className="h-4 w-4" />حذف</Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} destructive requireReason title={`حذف ${label}`} confirmLabel="نقل إلى سلة المحذوفات" loading={pending}
        message={<>سيُنقل السجل إلى سلة المحذوفات ويختفي من كل الشاشات والإجماليات، وتُعكس قيوده المحاسبية تلقائياً. يمكن للمدير استرجاعه لاحقاً.</>}
        onConfirm={async (reason) => { if (await submit('POST', '/api/recycle-bin', { op: 'delete', entityType, entityId, reason }, { success: 'تم النقل إلى سلة المحذوفات' })) { setOpen(false); onDone(); } }} />
    </>
  );
}
