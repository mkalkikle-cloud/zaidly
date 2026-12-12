'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader } from '@/ui/components/card';
import { Checkbox, Field, Input, Select, Textarea } from '@/ui/components/input';
import { Tabs, TabPanel } from '@/ui/components/tabs';
import { DateInput } from '@/ui/components/date-input';
import { RateInput } from '@/ui/components/money';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { formatDate, todayTripoli } from '@/domain/dates';
import { LIST_LABEL_AR, LIST_TYPES, CATEGORY_TABS } from '@/domain/seed-data';
import { toast } from 'sonner';
import { shrinkImage } from '@/ui/lib/shrink-image';

interface Item { id: string; listType: string; labelAr: string; code: string | null; parentId: string | null; sortOrder: number; isActive: boolean; isSystem: boolean; glAccountId: string | null; version: number }
interface Status { id: string; nameAr: string; category: string; systemKey: string | null; sortOrder: number; isActive: boolean; version: number }
interface Profile { nameAr: string; nameEn: string; address: string; phones: string[]; whatsapp: string; email?: string; footerText: string; termsText: string; logoFileId: string | null }

export function SettingsClient(p: {
  settings: Record<string, unknown>; rates: Array<{ id: string; effectiveDate: string; rate: string; note: string | null }>; lists: Record<string, Item[]>;
  statuses: Status[]; cascade: Array<{ containerStatusId: string; carStatusId: string | null }>; holidays: Array<{ date: string; name: string }>;
  expenseAccounts: Array<{ id: string; code: string; nameAr: string }>;
}) {
  const [tab, setTab] = useState('general');
  return (
    <div>
      <PageHeader title="الإعدادات" description="القيم الافتراضية والقوائم. تغيير أي إعداد لا يغيّر المعاملات السابقة — كل معاملة تحتفظ بقيمها وقت تسجيلها." />
      <Tabs value={tab} onValueChange={setTab} tabs={[
        { value: 'general', label: 'عام' }, { value: 'rates', label: 'أسعار الصرف' }, { value: 'lists', label: 'القوائم' },
        { value: 'statuses', label: 'حالات السيارات' }, { value: 'holidays', label: 'العطل الأمريكية' }, { value: 'company', label: 'بيانات الشركة والفواتير' },
      ]}>
        <TabPanel value="general"><General settings={p.settings} /></TabPanel>
        <TabPanel value="rates"><Rates rates={p.rates} /></TabPanel>
        <TabPanel value="lists"><Lists lists={p.lists} expenseAccounts={p.expenseAccounts} /></TabPanel>
        <TabPanel value="statuses"><Statuses statuses={p.statuses} cascade={p.cascade} containerStatuses={p.lists.CONTAINER_STATUS ?? []} /></TabPanel>
        <TabPanel value="holidays"><Holidays holidays={p.holidays} /></TabPanel>
        <TabPanel value="company"><Company profile={p.settings['company.profile'] as Profile} /></TabPanel>
      </Tabs>
    </div>
  );
}

function useSave() {
  const router = useRouter();
  const s = useSubmit();
  return { ...s, save: async (method: 'POST' | 'PUT', url: string, body: unknown) => { const r = await s.submit(method, url, body, { success: 'تم الحفظ' }); if (r) router.refresh(); return r; } };
}

function General({ settings }: { settings: Record<string, unknown> }) {
  const actor = useActor();
  const can = actor.can('SETTINGS', 'edit');
  const { save, pending } = useSave();
  const [customs, setCustoms] = useState(String(Number(settings['customs.rate']) * 100));
  const [days, setDays] = useState(String(settings['auction.deadlineBusinessDays']));
  const [eta, setEta] = useState(String(settings['alerts.etaDays']));
  const [overdue, setOverdue] = useState(String(settings['alerts.overdueBalanceDays']));
  const [warn, setWarn] = useState(String(settings['alerts.auctionDeadlineWarnDays']));
  const bs = settings['backup.schedule'] as { cron: string; keepDaily: number; keepMonthly: number; offsite: boolean };
  const [backup, setBackup] = useState({ hour: bs.cron.split(' ')[1] ?? '2', minute: bs.cron.split(' ')[0] ?? '0', keepDaily: String(bs.keepDaily), keepMonthly: String(bs.keepMonthly), offsite: bs.offsite });
  const row = (label: string, hint: string, el: React.ReactNode, onSave: () => void) => (
    <div className="grid items-end gap-2 border-b py-3 sm:grid-cols-[1fr_12rem_6rem]">
      <div><p className="font-semibold">{label}</p><p className="text-xs text-muted-foreground">{hint}</p></div>
      {el}
      {can && <Button size="sm" loading={pending} onClick={onSave}>حفظ</Button>}
    </div>
  );
  return (
    <Card><CardContent className="p-4">
      {row('نسبة الجمارك والرسوم على قيمة CIF (%)', 'تُحفظ النسبة مع كل سيارة عند احتساب التقدير؛ تغييرها لا يغيّر السيارات السابقة.', <Input dir="ltr" className="num" value={customs} disabled={!can} onChange={(e) => setCustoms(e.target.value)} />,
        () => save('PUT', '/api/settings/values', { key: 'customs.rate', value: (Number(customs) / 100).toFixed(6).replace(/0+$/, '').replace(/\.$/, '') }))}
      {row('مهلة دفع المزاد (أيام عمل أمريكية)', 'من الإثنين إلى الجمعة. تُحفظ مع كل سيارة عند إنشائها.', <Input dir="ltr" type="number" min={0} className="num" value={days} disabled={!can} onChange={(e) => setDays(e.target.value)} />,
        () => save('PUT', '/api/settings/values', { key: 'auction.deadlineBusinessDays', value: Number(days) }))}
      {row('تنبيه الحاويات القادمة خلال (يوم)', 'افتراضياً 14 يوماً.', <Input dir="ltr" type="number" className="num" value={eta} disabled={!can} onChange={(e) => setEta(e.target.value)} />,
        () => save('PUT', '/api/settings/values', { key: 'alerts.etaDays', value: Number(eta) }))}
      {row('اعتبار رصيد العميل متأخراً بعد (يوم)', 'من تاريخ تأكيد البيع.', <Input dir="ltr" type="number" className="num" value={overdue} disabled={!can} onChange={(e) => setOverdue(e.target.value)} />,
        () => save('PUT', '/api/settings/values', { key: 'alerts.overdueBalanceDays', value: Number(overdue) }))}
      {row('تنبيه قبل موعد دفع المزاد بـ (يوم عمل)', '', <Input dir="ltr" type="number" className="num" value={warn} disabled={!can} onChange={(e) => setWarn(e.target.value)} />,
        () => save('PUT', '/api/settings/values', { key: 'alerts.auctionDeadlineWarnDays', value: Number(warn) }))}
      {actor.isAdmin && (
        <div className="grid gap-2 py-3 sm:grid-cols-5">
          <div className="sm:col-span-5"><p className="font-semibold">جدول النسخ الاحتياطي التلقائي (بتوقيت طرابلس)</p><p className="text-xs text-muted-foreground">افتراضياً يومياً الساعة 02:00، الاحتفاظ بآخر 30 نسخة يومية و12 شهرية.</p></div>
          <Field label="الساعة"><Input dir="ltr" type="number" min={0} max={23} value={backup.hour} onChange={(e) => setBackup({ ...backup, hour: e.target.value })} /></Field>
          <Field label="الدقيقة"><Input dir="ltr" type="number" min={0} max={59} value={backup.minute} onChange={(e) => setBackup({ ...backup, minute: e.target.value })} /></Field>
          <Field label="نسخ يومية"><Input dir="ltr" type="number" min={1} value={backup.keepDaily} onChange={(e) => setBackup({ ...backup, keepDaily: e.target.value })} /></Field>
          <Field label="نسخ شهرية"><Input dir="ltr" type="number" min={0} value={backup.keepMonthly} onChange={(e) => setBackup({ ...backup, keepMonthly: e.target.value })} /></Field>
          <div className="flex flex-col justify-end gap-2">
            <Checkbox checked={backup.offsite} onChange={(v) => setBackup({ ...backup, offsite: v })} label="نسخة خارجية" />
            <Button size="sm" loading={pending} onClick={() => save('PUT', '/api/settings/values', { key: 'backup.schedule', value: { cron: `${Number(backup.minute)} ${Number(backup.hour)} * * *`, keepDaily: Number(backup.keepDaily), keepMonthly: Number(backup.keepMonthly), offsite: backup.offsite } })}>حفظ</Button>
          </div>
        </div>
      )}
    </CardContent></Card>
  );
}

function Rates({ rates }: { rates: Array<{ id: string; effectiveDate: string; rate: string; note: string | null }> }) {
  const actor = useActor();
  const { save, pending } = useSave();
  const [f, setF] = useState<{ date: string | null; rate: string; note: string }>({ date: todayTripoli(), rate: '', note: '' });
  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
      {actor.can('SETTINGS', 'edit') && (
        <Card><CardHeader><CardTitle>سعر صرف جديد</CardTitle></CardHeader><CardContent className="space-y-3">
          <Field label="التاريخ" required><DateInput value={f.date} onChange={(d) => setF({ ...f, date: d })} /></Field>
          <Field label="دينار ليبي لكل 1 دولار" required><RateInput value={f.rate} onChange={(v) => setF({ ...f, rate: v })} /></Field>
          <Field label="ملاحظة"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          <p className="text-xs text-muted-foreground">السعر الجديد يُقترح تلقائياً في المعاملات الجديدة من تاريخه. المعاملات السابقة تحتفظ بسعرها ولا تتغير.</p>
          <Button loading={pending} disabled={!f.date || !f.rate} onClick={async () => { if (await save('POST', '/api/settings/rates', { effectiveDate: f.date, rate: f.rate, note: f.note || null })) setF({ ...f, rate: '', note: '' }); }}>حفظ السعر</Button>
        </CardContent></Card>
      )}
      <Card><CardHeader><CardTitle>سجل أسعار الصرف</CardTitle></CardHeader><CardContent>
        <table className="w-full text-sm"><thead className="bg-muted"><tr><th className="p-2 text-start">من تاريخ</th><th className="p-2 text-start">السعر (د.ل/$)</th><th className="p-2 text-start">ملاحظة</th></tr></thead>
          <tbody>{rates.map((r, i) => <tr key={r.id} className="border-t"><td className="num p-2">{formatDate(r.effectiveDate.slice(0, 10))} {i === 0 && <Badge tone="green">الحالي</Badge>}</td><td className="num p-2 font-bold">{r.rate}</td><td className="p-2">{r.note}</td></tr>)}</tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}

const EDITABLE_LISTS = [LIST_TYPES.AUCTION, LIST_TYPES.MAKE, LIST_TYPES.MODEL, LIST_TYPES.DAMAGE_TYPE, LIST_TYPES.PORT_LOADING, LIST_TYPES.PORT_ARRIVAL, LIST_TYPES.PAYMENT_METHOD, LIST_TYPES.EXPENSE_CATEGORY, LIST_TYPES.FINE_TYPE, LIST_TYPES.CONTAINER_STATUS, LIST_TYPES.CITY];

function Lists({ lists, expenseAccounts }: { lists: Record<string, Item[]>; expenseAccounts: Array<{ id: string; code: string; nameAr: string }> }) {
  const actor = useActor();
  const can = actor.can('SETTINGS', 'edit');
  const { save, pending } = useSave();
  const [type, setType] = useState<string>(LIST_TYPES.AUCTION);
  const [make, setMake] = useState('');
  const [label, setLabel] = useState('');
  const [gl, setGl] = useState('');
  const items = (lists[type] ?? []).filter((i) => type !== 'MODEL' || i.parentId === make);
  return (
    <Card><CardContent className="space-y-3 p-4">
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="القائمة"><Select value={type} onChange={(e) => setType(e.target.value)} options={EDITABLE_LISTS.map((t) => ({ value: t, label: LIST_LABEL_AR[t] }))} /></Field>
        {type === 'MODEL' && <Field label="الماركة"><Select placeholder="اختر الماركة" value={make} onChange={(e) => setMake(e.target.value)} options={(lists.MAKE ?? []).map((m) => ({ value: m.id, label: m.labelAr }))} /></Field>}
      </div>
      {can && (type !== 'MODEL' || make) && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="عنصر جديد" className="min-w-60 flex-1"><Input value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
          {type === 'EXPENSE_CATEGORY' && <Field label="الحساب المحاسبي"><Select placeholder="مصاريف أخرى" value={gl} onChange={(e) => setGl(e.target.value)} options={expenseAccounts.map((a) => ({ value: a.id, label: `${a.code} ${a.nameAr}` }))} /></Field>}
          <Button loading={pending} disabled={!label.trim()} onClick={async () => { if (await save('POST', '/api/settings/lists', { listType: type, labelAr: label, parentId: type === 'MODEL' ? make : null, glAccountId: gl || null })) setLabel(''); }}>إضافة</Button>
        </div>
      )}
      <div className="divide-y rounded border">
        {items.map((i) => <ItemRow key={i.id} item={i} can={can} expenseAccounts={expenseAccounts} />)}
        {items.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">لا توجد عناصر.</p>}
      </div>
    </CardContent></Card>
  );
}

function ItemRow({ item, can, expenseAccounts }: { item: Item; can: boolean; expenseAccounts: Array<{ id: string; code: string; nameAr: string }> }) {
  const { save, pending } = useSave();
  const [label, setLabel] = useState(item.labelAr);
  const [sort, setSort] = useState(String(item.sortOrder));
  const [gl, setGl] = useState(item.glAccountId ?? '');
  return (
    <div className="flex flex-wrap items-center gap-2 p-2">
      <Input className="max-w-xs" value={label} disabled={!can} onChange={(e) => setLabel(e.target.value)} />
      <Input className="num w-20" dir="ltr" type="number" value={sort} disabled={!can} onChange={(e) => setSort(e.target.value)} title="الترتيب" />
      {item.listType === 'EXPENSE_CATEGORY' && <Select className="max-w-xs" value={gl} disabled={!can} onChange={(e) => setGl(e.target.value)} options={expenseAccounts.map((a) => ({ value: a.id, label: `${a.code} ${a.nameAr}` }))} />}
      {!item.isActive && <Badge tone="gray">موقوف</Badge>}
      {can && <>
        <Button size="sm" variant="outline" loading={pending} onClick={() => save('POST', '/api/settings/lists', { id: item.id, listType: item.listType, labelAr: label, sortOrder: Number(sort), glAccountId: gl || null, parentId: item.parentId, version: item.version })}>حفظ</Button>
        <Button size="sm" variant="ghost" onClick={() => save('POST', '/api/settings/lists', { id: item.id, listType: item.listType, labelAr: item.labelAr, isActive: !item.isActive, parentId: item.parentId, version: item.version })}>{item.isActive ? 'إيقاف' : 'تفعيل'}</Button>
      </>}
    </div>
  );
}

const CATS = CATEGORY_TABS.filter((c) => c.category !== 'ALL').map((c) => ({ value: c.category as string, label: c.labelAr }));

function Statuses({ statuses, cascade, containerStatuses }: { statuses: Status[]; cascade: Array<{ containerStatusId: string; carStatusId: string | null }>; containerStatuses: Item[] }) {
  const actor = useActor();
  const can = actor.can('SETTINGS', 'edit');
  const { save, pending } = useSave();
  const [n, setN] = useState({ nameAr: '', category: 'PRE_SHIPPING', sortOrder: '' });
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>حالات السيارة والتبويب التابع لها</CardTitle></CardHeader><CardContent className="space-y-2">
        {statuses.map((s) => <StatusRow key={s.id} s={s} can={can} />)}
        {can && (
          <div className="flex flex-wrap items-end gap-2 border-t pt-3">
            <Field label="حالة جديدة" className="flex-1"><Input value={n.nameAr} onChange={(e) => setN({ ...n, nameAr: e.target.value })} /></Field>
            <Field label="التبويب"><Select value={n.category} onChange={(e) => setN({ ...n, category: e.target.value })} options={CATS} /></Field>
            <Field label="الترتيب"><Input className="w-20" dir="ltr" type="number" value={n.sortOrder} onChange={(e) => setN({ ...n, sortOrder: e.target.value })} /></Field>
            <Button loading={pending} disabled={!n.nameAr || !n.sortOrder} onClick={async () => { if (await save('POST', '/api/settings/statuses', { nameAr: n.nameAr, category: n.category, sortOrder: Number(n.sortOrder) })) setN({ nameAr: '', category: 'PRE_SHIPPING', sortOrder: '' }); }}>إضافة</Button>
          </div>
        )}
        <p className="text-xs text-muted-foreground">الترتيب يحدد مراحل التقدم؛ الرجوع لحالة بترتيب أقل يتطلب تأكيداً.</p>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>تحديث سيارات الحاوية تلقائياً عند تغيير حالتها</CardTitle></CardHeader><CardContent className="space-y-2">
        {containerStatuses.map((c) => {
          const cur = cascade.find((x) => x.containerStatusId === c.id)?.carStatusId ?? '';
          return (
            <div key={c.id} className="grid grid-cols-2 items-center gap-2">
              <span className="font-semibold">{c.labelAr}</span>
              <Select placeholder="— لا تغيير —" value={cur} disabled={!can} onChange={(e) => save('POST', '/api/settings/cascade', { containerStatusId: c.id, carStatusId: e.target.value || null })}
                options={statuses.filter((s) => s.isActive).map((s) => ({ value: s.id, label: s.nameAr }))} />
            </div>
          );
        })}
      </CardContent></Card>
    </div>
  );
}

function StatusRow({ s, can }: { s: Status; can: boolean }) {
  const { save, pending } = useSave();
  const [name, setName] = useState(s.nameAr);
  const [cat, setCat] = useState(s.category);
  const [sort, setSort] = useState(String(s.sortOrder));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input className="max-w-xs flex-1" value={name} disabled={!can} onChange={(e) => setName(e.target.value)} />
      <Select className="w-40" value={cat} disabled={!can || !!s.systemKey} onChange={(e) => setCat(e.target.value)} options={CATS} />
      <Input className="num w-16" dir="ltr" type="number" value={sort} disabled={!can} onChange={(e) => setSort(e.target.value)} />
      {s.systemKey && <Badge tone="gray">أساسية</Badge>}
      {!s.isActive && <Badge tone="gray">موقوفة</Badge>}
      {can && <Button size="sm" variant="outline" loading={pending} onClick={() => save('POST', '/api/settings/statuses', { id: s.id, nameAr: name, category: cat, sortOrder: Number(sort), version: s.version })}>حفظ</Button>}
      {can && !s.systemKey && <Button size="sm" variant="ghost" onClick={() => save('POST', '/api/settings/statuses', { id: s.id, nameAr: s.nameAr, category: s.category, sortOrder: s.sortOrder, isActive: !s.isActive, version: s.version })}>{s.isActive ? 'إيقاف' : 'تفعيل'}</Button>}
    </div>
  );
}

function Holidays({ holidays }: { holidays: Array<{ date: string; name: string }> }) {
  const actor = useActor();
  const { save, pending } = useSave();
  const [d, setD] = useState<string | null>(null);
  const [name, setName] = useState('');
  return (
    <Card><CardContent className="space-y-3 p-4">
      <p className="text-sm text-muted-foreground">أيام العمل الأمريكية لاحتساب موعد دفع المزاد هي من الإثنين إلى الجمعة. أضف هنا العطل الرسمية الأمريكية إن أردت استثناءها (القائمة فارغة افتراضياً مثل معادلة WORKDAY في الإكسل).</p>
      {actor.can('SETTINGS', 'edit') && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="التاريخ"><DateInput value={d} onChange={setD} /></Field>
          <Field label="اسم العطلة"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Button loading={pending} disabled={!d || !name} onClick={async () => { if (await save('POST', '/api/settings/holidays', { date: d, name })) { setD(null); setName(''); } }}>إضافة</Button>
        </div>
      )}
      <div className="divide-y rounded border">
        {holidays.map((h) => (
          <div key={h.date} className="flex items-center justify-between p-2 text-sm">
            <span><span className="num">{formatDate(h.date.slice(0, 10))}</span> — {h.name}</span>
            {actor.can('SETTINGS', 'edit') && <Button size="sm" variant="ghost" onClick={() => save('POST', '/api/settings/holidays', { date: h.date.slice(0, 10), name: null })}>حذف</Button>}
          </div>
        ))}
        {holidays.length === 0 && <p className="p-3 text-center text-sm text-muted-foreground">لا توجد عطل مضافة.</p>}
      </div>
    </CardContent></Card>
  );
}

function Company({ profile }: { profile: Profile }) {
  const actor = useActor();
  const can = actor.can('SETTINGS', 'edit');
  const { save, pending } = useSave();
  const [f, setF] = useState({ ...profile, phonesText: profile.phones.join('، ') });
  const [uploading, setUploading] = useState(false);
  return (
    <Card><CardContent className="grid gap-3 p-4 md:grid-cols-2">
      <Field label="اسم الشركة (عربي)" required><Input value={f.nameAr} disabled={!can} onChange={(e) => setF({ ...f, nameAr: e.target.value })} /></Field>
      <Field label="اسم الشركة (إنجليزي)"><Input dir="ltr" value={f.nameEn} disabled={!can} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
      <Field label="العنوان"><Input value={f.address} disabled={!can} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <Field label="أرقام الهاتف (افصل بفاصلة)"><Input dir="ltr" value={f.phonesText} disabled={!can} onChange={(e) => setF({ ...f, phonesText: e.target.value })} /></Field>
      <Field label="رقم واتساب (بالصيغة الدولية، مثال 218912345678)"><Input dir="ltr" value={f.whatsapp} disabled={!can} onChange={(e) => setF({ ...f, whatsapp: e.target.value.replace(/[^\d]/g, '') })} /></Field>
      <Field label="البريد الإلكتروني (يظهر في الموقع)"><Input dir="ltr" type="email" value={f.email ?? ''} disabled={!can} onChange={(e) => setF({ ...f, email: e.target.value.trim() })} /></Field>
      <Field label="الشعار">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {f.logoFileId && <img src={`/api/files/${f.logoFileId}`} alt="الشعار" className="h-12 rounded border" />}
          {can && <input type="file" accept="image/*" disabled={uploading} onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setUploading(true);
            const fd = new FormData();
            fd.append('file', await shrinkImage(file));
            const res = await fetch('/api/files/upload', { method: 'POST', body: fd });
            const j = await res.json();
            setUploading(false);
            if (!res.ok) { toast.error(j.error?.message ?? 'فشل الرفع'); return; }
            setF((x) => ({ ...x, logoFileId: j.data.id }));
            toast.success('تم رفع الشعار — اضغط حفظ');
          }} />}
        </div>
      </Field>
      <Field label="نص التذييل في المستندات" className="md:col-span-2"><Input value={f.footerText} disabled={!can} onChange={(e) => setF({ ...f, footerText: e.target.value })} /></Field>
      <Field label="الشروط والأحكام على الفواتير" className="md:col-span-2"><Textarea value={f.termsText} disabled={!can} onChange={(e) => setF({ ...f, termsText: e.target.value })} /></Field>
      {can && <div className="md:col-span-2"><Button loading={pending} onClick={() => save('PUT', '/api/settings/values', { key: 'company.profile', value: { nameAr: f.nameAr, nameEn: f.nameEn, address: f.address, phones: f.phonesText.split(/[,،]/).map((x) => x.trim()).filter(Boolean), whatsapp: f.whatsapp, email: f.email || undefined, footerText: f.footerText, termsText: f.termsText, logoFileId: f.logoFileId } })}>حفظ بيانات الشركة</Button></div>}
    </CardContent></Card>
  );
}
