'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle, PageHeader, Badge } from '@/ui/components/card';
import { Field, Input } from '@/ui/components/input';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { formatDateTime } from '@/domain/dates';

interface S { id: string; ip: string | null; userAgent: string | null; createdAt: string; lastSeenAt: string }

export function AccountClient({ sessions, currentSessionId, totpEnabled }: { sessions: S[]; currentSessionId: string | null; totpEnabled: boolean }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending } = useSubmit<{ secret: string; qr: string }>();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [enroll, setEnroll] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  return (
    <div className="space-y-4">
      <PageHeader title="حسابي والأمان" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>تغيير كلمة المرور</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Field label="الحالية"><Input type="password" dir="ltr" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
            <Field label="الجديدة" hint="10 أحرف على الأقل، حروف وأرقام"><Input type="password" dir="ltr" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
            <Button loading={pending} onClick={async () => { if (await submit('POST', '/api/auth/password', pw, { success: 'تم تغيير كلمة المرور وإنهاء الجلسات الأخرى' })) setPw({ current: '', next: '' }); }}>حفظ</Button>
          </CardContent>
        </Card>
        {actor.isAdmin && (
          <Card>
            <CardHeader><CardTitle>التحقق الثنائي (2FA) {totpEnabled && <Badge tone="green">مفعّل</Badge>}</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {!totpEnabled && !enroll && <Button onClick={async () => { const r = await submit('POST', '/api/auth/totp/begin', {}); if (r) setEnroll(r); }}>تفعيل التحقق الثنائي</Button>}
              {enroll && (
                <>
                  <p>امسح الرمز بتطبيق المصادقة (Google Authenticator أو Microsoft Authenticator) ثم أدخل الرمز الظاهر.</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={enroll.qr} alt="رمز QR" className="h-44 w-44" />
                  <p className="num text-xs">{enroll.secret}</p>
                  <Field label="الرمز"><Input dir="ltr" className="num" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
                  <Button loading={pending} onClick={async () => { if (await submit('POST', '/api/auth/totp/confirm', { code }, { success: 'تم تفعيل التحقق الثنائي' })) { setEnroll(null); router.refresh(); } }}>تأكيد</Button>
                </>
              )}
              {totpEnabled && <Button variant="outline" onClick={async () => { if (await submit('DELETE', '/api/auth/totp/confirm', undefined, { success: 'تم الإيقاف' })) router.refresh(); }}>إيقاف التحقق الثنائي</Button>}
            </CardContent>
          </Card>
        )}
      </div>
      <Card>
        <CardHeader><CardTitle>الجلسات النشطة</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm">
              <div>
                <p className="num text-xs">{s.userAgent ?? '—'}</p>
                <p className="text-xs text-muted-foreground">IP: <span className="num">{s.ip ?? '—'}</span> · آخر نشاط: <span className="num">{formatDateTime(new Date(s.lastSeenAt))}</span></p>
              </div>
              {s.id === currentSessionId && <Badge tone="green">الجلسة الحالية</Badge>}
            </div>
          ))}
          <Button variant="destructive" loading={pending} onClick={async () => { if (await submit('POST', '/api/auth/logout-all', { userId: actor.userId })) { router.replace('/login'); } }}>تسجيل الخروج من جميع الأجهزة</Button>
        </CardContent>
      </Card>
    </div>
  );
}
