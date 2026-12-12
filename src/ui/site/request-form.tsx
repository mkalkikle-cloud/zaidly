'use client';
import { useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import { api, ApiError } from '@/ui/lib/api-client';

export type RequestKind = 'CALCULATOR' | 'FIND_CAR' | 'LISTING' | 'CONTACT';

/** Name + phone + note, posted to /api/public/requests with whatever the page collected in `payload`. */
export function RequestForm({ kind, payload, orderId, submitLabel = 'ابعت الطلب', messageLabel = 'ملاحظة (اختياري)', onDone, narrow }: {
  kind: RequestKind; payload: () => Record<string, unknown>; orderId?: string; submitLabel?: string; messageLabel?: string; onDone?: (no: string) => void; narrow?: boolean;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const span = narrow ? '' : 'sm:col-span-2';
  if (done) return <p role="status" className="flex items-center gap-2 rounded-xl bg-green-50 p-4 font-bold text-green-800"><CheckCircle2 className="h-5 w-5" aria-hidden /> وصلنا طلبك رقم <span className="num">{done}</span>. نتواصلوا معاك قريب على رقمك.</p>;
  return (
    <form
      className={`relative grid gap-3 ${narrow ? '' : 'sm:grid-cols-2'}`}
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        setError(null);
        try {
          const r = await api<{ requestNo: string }>('POST', '/api/public/requests', { kind, name, phone, message: message || null, orderId: orderId ?? null, payload: payload(), website });
          setDone(r.requestNo);
          onDone?.(r.requestNo);
        } catch (err) {
          setError(err instanceof ApiError ? err.message : 'تعذر إرسال الطلب. حاول مرة ثانية.');
        } finally {
          setPending(false);
        }
      }}
    >
      <div><label htmlFor={`rf-name-${kind}`} className="mb-1.5 block text-sm font-bold text-brand-navy">الاسم</label><input id={`rf-name-${kind}`} required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="h-12 w-full rounded-xl border bg-white px-4" /></div>
      <div><label htmlFor={`rf-phone-${kind}`} className="mb-1.5 block text-sm font-bold text-brand-navy">رقم الهاتف (واتساب)</label><input id={`rf-phone-${kind}`} required dir="ltr" type="tel" inputMode="tel" placeholder="09XXXXXXXX" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} className="num h-12 w-full rounded-xl border bg-white px-4" /></div>
      <div className={span}><label htmlFor={`rf-msg-${kind}`} className="mb-1.5 block text-sm font-bold text-brand-navy">{messageLabel}</label><textarea id={`rf-msg-${kind}`} rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} className="w-full rounded-xl border bg-white px-4 py-3" /></div>
      {/* honeypot: hidden from people, filled by simple bots */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label htmlFor={`rf-web-${kind}`}>الموقع</label><input id={`rf-web-${kind}`} tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></div>
      {error && <p role="alert" className={`text-sm font-semibold text-red-700 ${span}`}>{error}</p>}
      <button type="submit" disabled={pending} className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-yellow px-6 font-extrabold text-slate-900 disabled:opacity-60 ${span}`}><Send className="h-5 w-5" aria-hidden /> {pending ? 'جاري الإرسال…' : submitLabel}</button>
    </form>
  );
}
