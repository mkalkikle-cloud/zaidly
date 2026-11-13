'use client';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Button } from '../components/button';
import { api } from '../lib/api-client';
import { formatDateTime } from '@/domain/dates';

interface H { id: string; at: string; username: string | null; action: string; descriptionAr: string }

/** "Who did what" timeline of one record (from the audit log). */
export function HistoryTimeline({ module, entityType, entityId }: { module: string; entityType: string; entityId: string }) {
  const [items, setItems] = useState<H[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    api<H[]>('GET', `/api/audit/entity?module=${module}&entityType=${entityType}&entityId=${entityId}`).then(setItems).catch(() => setItems([]));
  }, [open, module, entityType, entityId]);
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between"><CardTitle>سجل التعديلات</CardTitle><Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>{open ? 'إخفاء' : 'عرض'}</Button></CardHeader>
      {open && (
        <CardContent>
          <ul className="space-y-1 text-sm">
            {(items ?? []).map((h) => <li key={h.id} className="border-b py-1"><span className="num text-xs text-muted-foreground">{formatDateTime(new Date(h.at))}</span> · <b>{h.username ?? 'النظام'}</b> · {h.descriptionAr}</li>)}
            {items?.length === 0 && <li className="text-muted-foreground">لا يوجد سجل.</li>}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
