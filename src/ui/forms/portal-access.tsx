'use client';
import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Field, Input } from '../components/input';
import { useActor } from '../lib/actor-context';
import { api } from '../lib/api-client';
import { useSubmit } from '../lib/hooks';
import { formatDateTime } from '@/domain/dates';
import { toWhatsAppNumber } from '@/domain/phone';

interface Access { loginPhone: string; isActive: boolean; lastLoginAt: string | null; passwordSetAt: string }

/** Staff: give a customer a website login (phone + password), reset it, or disable it (T31). */
export function PortalAccess({ customerId, defaultPhone, customerName }: { customerId: string; defaultPhone: string | null; customerName: string }) {
  const actor = useActor();
  const { submit, pending } = useSubmit<{ loginPhone: string; password: string }>();
  const [access, setAccess] = useState<Access | null | undefined>(undefined);
  const [phone, setPhone] = useState(defaultPhone ?? '');
  const [issued, setIssued] = useState<{ loginPhone: string; password: string } | null>(null);
  const load = async () => setAccess(await api<Access | null>('GET', `/api/customers/${customerId}/portal`));
  useEffect(() => { if (actor.can('WEBSITE', 'view')) void load(); }, [customerId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!actor.can('WEBSITE', 'view')) return null;
  const canEdit = actor.can('WEBSITE', 'edit');
  const site = typeof window !== 'undefined' ? window.location.origin : '';
  const message = issued ? `أهلاً ${customerName}، تقدر تتابع سياراتك وكشف حسابك في موقع زايدلي:\n${site}/portal\nرقم الهاتف: ${issued.loginPhone}\nكلمة السر: ${issued.password}\nننصحك تغيرها بعد أول دخول.` : '';
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><Globe className="h-4 w-4" />حساب العميل في الموقع</CardTitle>
        {access === undefined ? null : access === null ? <Badge tone="gray">ما عندهش حساب</Badge> : access.isActive ? <Badge tone="green">مفعّل</Badge> : <Badge tone="red">موقوف</Badge>}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {access && <p className="text-muted-foreground">رقم الدخول <span className="num font-semibold text-foreground">{access.loginPhone}</span> · آخر دخول {access.lastLoginAt ? formatDateTime(new Date(access.lastLoginAt)) : 'ما دخلش بعد'} · كلمة السر تعينت {formatDateTime(new Date(access.passwordSetAt))}</p>}
        {canEdit && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="رقم الهاتف للدخول" className="min-w-48 flex-1"><Input dir="ltr" className="num" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
            <Button loading={pending} disabled={phone.replace(/\D/g, '').length < 9} onClick={async () => {
              const r = await submit('POST', `/api/customers/${customerId}/portal`, { op: 'set', phone });
              if (r) { setIssued(r); await load(); }
            }}>{access ? 'كلمة سر جديدة' : 'إنشاء حساب'}</Button>
            {access?.isActive && <Button variant="outline" onClick={async () => {
              if (!confirm('إيقاف حساب العميل في الموقع؟ يتم تسجيل خروجه من كل الأجهزة.')) return;
              const r = await submit('POST', `/api/customers/${customerId}/portal`, { op: 'disable' }, { success: 'تم الإيقاف' });
              if (r) await load();
            }}>إيقاف الحساب</Button>}
          </div>
        )}
        {issued && (
          <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
            <p className="font-semibold">كلمة السر الجديدة (تظهر مرة وحدة بس): <span className="num text-lg">{issued.password}</span></p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={async () => { await navigator.clipboard.writeText(message); toast.success('تم النسخ'); }}>نسخ الرسالة</Button>
              <Button size="sm" variant="outline" asChild><a href={`https://wa.me/${toWhatsAppNumber(issued.loginPhone)}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">إرسال عبر واتساب</a></Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
