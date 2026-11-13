'use client';
import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../lib/cn';
import { Button } from './button';
import { Input, Field } from './input';

export function Dialog({ open, onOpenChange, title, description, children, footer, wide }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children?: React.ReactNode; footer?: React.ReactNode; wide?: boolean;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <D.Content dir="rtl" className={cn('fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[95vw] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-background p-5 shadow-xl', wide ? 'max-w-4xl' : 'max-w-lg')}>
          <div className="mb-3 flex items-start justify-between gap-4">
            <div>
              <D.Title className="text-lg font-bold">{title}</D.Title>
              {description ? <D.Description className="text-sm text-muted-foreground">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close className="rounded p-1 hover:bg-accent" aria-label="إغلاق"><X className="h-4 w-4" /></D.Close>
          </div>
          {children}
          {footer && <div className="mt-4 flex flex-wrap justify-end gap-2">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Confirmation for destructive actions; optional reason and/or typed confirmation. */
export function ConfirmDialog({ open, onOpenChange, title, message, confirmLabel = 'تأكيد', destructive, requireReason, typedConfirmation, loading, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; message: React.ReactNode; confirmLabel?: string; destructive?: boolean;
  requireReason?: boolean; typedConfirmation?: string; loading?: boolean; onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = React.useState('');
  const [typed, setTyped] = React.useState('');
  React.useEffect(() => { if (!open) { setReason(''); setTyped(''); } }, [open]);
  const ok = (!requireReason || reason.trim().length >= 3) && (!typedConfirmation || typed.trim() === typedConfirmation);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
        <Button variant={destructive ? 'destructive' : 'default'} disabled={!ok} loading={loading} onClick={() => onConfirm(reason.trim())}>{confirmLabel}</Button>
      </>}>
      <div className="space-y-3 text-sm">
        <div>{message}</div>
        {requireReason && <Field label="السبب" required><Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>}
        {typedConfirmation && (
          <Field label={`اكتب «${typedConfirmation}» للتأكيد`} required><Input value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
        )}
      </div>
    </Dialog>
  );
}

export function ConflictDialog({ open, onReload }: { open: boolean; onReload: () => void }) {
  return (
    <Dialog open={open} onOpenChange={() => undefined} title="تعارض في التعديل"
      footer={<Button onClick={onReload}>إعادة تحميل البيانات الأحدث</Button>}>
      <p className="text-sm">قام مستخدم آخر بتعديل هذا السجل بعد أن فتحته. لم يتم حفظ تغييراتك حتى لا تُستبدل تعديلاته. أعد تحميل الصفحة، راجع البيانات الجديدة، ثم أدخل تغييراتك مرة أخرى.</p>
    </Dialog>
  );
}
