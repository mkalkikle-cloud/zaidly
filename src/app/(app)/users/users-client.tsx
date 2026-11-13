'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';
import { Badge, Card, CardContent, PageHeader } from '@/ui/components/card';
import { Dialog, ConfirmDialog, ConflictDialog } from '@/ui/components/dialog';
import { Checkbox, Field, Input, Select } from '@/ui/components/input';
import { Tabs, TabPanel } from '@/ui/components/tabs';
import { useActor } from '@/ui/lib/actor-context';
import { useSubmit } from '@/ui/lib/hooks';
import { formatDateTime } from '@/domain/dates';
import { ACTIONS, ACTION_LABEL_AR, ADMIN_CAPABILITIES, CAPABILITY_LABEL_AR, FIELD_KEYS, FIELD_LABEL_AR, MODULES, MODULE_LABEL_AR } from '@/domain/permissions';

interface RoleRow { id: string; code: string; nameAr: string; isAdmin: boolean; isSystem: boolean; discountLimitUsd: string; dateWindowDaysBack: number; dateWindowDaysForward: number; version: number; permissions: Array<{ module: string; action: string }>; fieldPermissions: Array<{ fieldKey: string }>; _count: { users: number } }
interface UserRow { id: string; username: string; fullName: string; email: string | null; isActive: boolean; isSuperAdmin: boolean; lastLoginAt: string | null; lockedUntil: string | null; totpEnabled: boolean; version: number; role: { id: string; nameAr: string; isAdmin: boolean }; adminGrants: Array<{ capability: string }>; _count: { sessions: number } }

export function UsersClient({ users, roles }: { users: UserRow[]; roles: RoleRow[] }) {
  const [tab, setTab] = useState('users');
  return (
    <div>
      <PageHeader title="المستخدمون والأدوار" description="إدارة حسابات الموظفين، الأدوار، ومصفوفة الصلاحيات." />
      <Tabs value={tab} onValueChange={setTab} tabs={[{ value: 'users', label: 'المستخدمون' }, { value: 'roles', label: 'الأدوار والصلاحيات' }]}>
        <TabPanel value="users"><UsersTab users={users} roles={roles} /></TabPanel>
        <TabPanel value="roles"><RolesTab roles={roles} /></TabPanel>
      </Tabs>
    </div>
  );
}

function UsersTab({ users, roles }: { users: UserRow[]; roles: RoleRow[] }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending, fieldErrors, conflict } = useSubmit();
  const [edit, setEdit] = useState<UserRow | 'new' | null>(null);
  const [f, setF] = useState({ username: '', fullName: '', email: '', password: '', roleId: '' });
  const [reset, setReset] = useState<UserRow | null>(null);
  const [tempPw, setTempPw] = useState('');
  const [grants, setGrants] = useState<UserRow | null>(null);
  const [caps, setCaps] = useState<string[]>([]);
  const [toggle, setToggle] = useState<UserRow | null>(null);
  const roleOpts = roles.filter((r) => actor.isSuperAdmin || !r.isAdmin).map((r) => ({ value: r.id, label: r.nameAr }));
  const open = (u: UserRow | 'new') => {
    setEdit(u);
    setF(u === 'new' ? { username: '', fullName: '', email: '', password: '', roleId: roleOpts[0]?.value ?? '' } : { username: u.username, fullName: u.fullName, email: u.email ?? '', password: '', roleId: u.role.id });
  };
  const op = async (id: string, body: unknown, success: string) => {
    if (await submit('POST', `/api/users/${id}`, body, { success })) router.refresh();
  };
  return (
    <>
      {actor.can('USERS', 'create') && <div className="mb-3"><Button onClick={() => open('new')}>+ مستخدم جديد</Button></div>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {users.map((u) => (
          <Card key={u.id} className={u.isActive ? '' : 'opacity-60'}>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{u.fullName}</p>
                  <p className="num text-xs text-muted-foreground">{u.username}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-1">
                  {u.isSuperAdmin && <Badge tone="red">المدير العام</Badge>}
                  <Badge tone={u.role.isAdmin ? 'amber' : 'blue'}>{u.role.nameAr}</Badge>
                  {!u.isActive && <Badge tone="gray">موقوف</Badge>}
                  {u.lockedUntil && new Date(u.lockedUntil) > new Date() && <Badge tone="red">مقفل</Badge>}
                  {u.totpEnabled && <Badge tone="green">2FA</Badge>}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">آخر دخول: <span className="num">{u.lastLoginAt ? formatDateTime(new Date(u.lastLoginAt)) : '—'}</span> · جلسات نشطة: <span className="num">{u._count.sessions}</span></p>
              {u.adminGrants.length > 0 && <p className="text-xs">صلاحيات خاصة: {u.adminGrants.map((g) => CAPABILITY_LABEL_AR[g.capability as keyof typeof CAPABILITY_LABEL_AR]).join('، ')}</p>}
              <div className="flex flex-wrap gap-1 pt-1">
                {actor.can('USERS', 'edit') && <Button size="sm" variant="outline" onClick={() => open(u)}>تعديل</Button>}
                {actor.isAdmin && !u.isSuperAdmin && <Button size="sm" variant="outline" onClick={() => { setReset(u); setTempPw(''); }}>إعادة تعيين كلمة المرور</Button>}
                {actor.isAdmin && <Button size="sm" variant="outline" onClick={() => op(u.id, { op: 'logoutAll' }, 'تم تسجيل الخروج من جميع الأجهزة')}>خروج من كل الأجهزة</Button>}
                {actor.isAdmin && u.lockedUntil && <Button size="sm" variant="outline" onClick={() => op(u.id, { op: 'unlock' }, 'تم فك القفل')}>فك القفل</Button>}
                {actor.isSuperAdmin && u.totpEnabled && u.id !== actor.userId && <Button size="sm" variant="outline" onClick={() => op(u.id, { op: 'disable2fa' }, 'تم إيقاف التحقق الثنائي')}>إيقاف 2FA</Button>}
                {actor.isSuperAdmin && !u.role.isAdmin && <Button size="sm" variant="outline" onClick={() => { setGrants(u); setCaps(u.adminGrants.map((g) => g.capability)); }}>صلاحيات خاصة</Button>}
                {actor.can('USERS', 'edit') && !u.isSuperAdmin && u.id !== actor.userId && (
                  <Button size="sm" variant={u.isActive ? 'destructive' : 'secondary'} onClick={() => setToggle(u)}>{u.isActive ? 'إيقاف' : 'تفعيل'}</Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={edit === 'new' ? 'مستخدم جديد' : 'تعديل مستخدم'}
        footer={<Button loading={pending} onClick={async () => {
          const ok = edit === 'new'
            ? await submit('POST', '/api/users', f, { success: 'تم إنشاء المستخدم — سيُطلب منه تغيير كلمة المرور عند أول دخول' })
            : await submit('PUT', `/api/users/${(edit as UserRow).id}`, { fullName: f.fullName, email: f.email, roleId: f.roleId, version: (edit as UserRow).version }, { success: 'تم الحفظ' });
          if (ok) { setEdit(null); router.refresh(); }
        }}>حفظ</Button>}>
        <div className="grid gap-3">
          {edit === 'new' && <Field label="اسم المستخدم" required error={fieldErrors.username}><Input dir="ltr" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>}
          <Field label="الاسم الكامل" required error={fieldErrors.fullName}><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
          <Field label="البريد الإلكتروني" error={fieldErrors.email}><Input dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="الدور" required><Select options={roleOpts} value={f.roleId} onChange={(e) => setF({ ...f, roleId: e.target.value })} /></Field>
          {edit === 'new' && <Field label="كلمة مرور مؤقتة" required hint="10 أحرف على الأقل، حروف وأرقام" error={fieldErrors.password}><Input dir="ltr" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>}
        </div>
      </Dialog>

      <Dialog open={!!reset} onOpenChange={(o) => !o && setReset(null)} title={`إعادة تعيين كلمة مرور ${reset?.fullName ?? ''}`}
        footer={<Button loading={pending} disabled={tempPw.length < 10} onClick={async () => { if (reset) { await op(reset.id, { op: 'reset', tempPassword: tempPw }, 'تم التعيين — سيُلزم المستخدم بتغييرها'); setReset(null); } }}>تعيين</Button>}>
        <Field label="كلمة المرور المؤقتة" hint="سيتم إنهاء جميع جلساته وإلزامه بتغييرها عند الدخول"><Input dir="ltr" value={tempPw} onChange={(e) => setTempPw(e.target.value)} /></Field>
      </Dialog>

      <Dialog open={!!grants} onOpenChange={(o) => !o && setGrants(null)} title="صلاحيات المدير الخاصة"
        description="هذه الصلاحيات خاصة بالمدير ولا يمنحها إلا المدير العام."
        footer={<Button loading={pending} onClick={async () => { if (grants) { await op(grants.id, { op: 'grants', capabilities: caps }, 'تم الحفظ'); setGrants(null); } }}>حفظ</Button>}>
        <div className="flex flex-col gap-2">
          {ADMIN_CAPABILITIES.map((c) => (
            <Checkbox key={c} checked={caps.includes(c)} onChange={(v) => setCaps(v ? [...caps, c] : caps.filter((x) => x !== c))} label={CAPABILITY_LABEL_AR[c]} />
          ))}
        </div>
      </Dialog>

      <ConfirmDialog open={!!toggle} onOpenChange={(o) => !o && setToggle(null)} destructive={toggle?.isActive}
        title={toggle?.isActive ? 'إيقاف المستخدم' : 'تفعيل المستخدم'}
        message={toggle?.isActive ? `سيتم إيقاف «${toggle.fullName}» وإنهاء جلساته. لا يُحذف المستخدم أبداً حفاظاً على السجل.` : `تفعيل «${toggle?.fullName}»؟`}
        loading={pending} onConfirm={async () => { if (toggle) { await op(toggle.id, { op: 'active', active: !toggle.isActive }, 'تم'); setToggle(null); } }} />
      <ConflictDialog open={conflict} onReload={() => window.location.reload()} />
    </>
  );
}

function RolesTab({ roles }: { roles: RoleRow[] }) {
  const actor = useActor();
  const router = useRouter();
  const { submit, pending, conflict } = useSubmit();
  const [edit, setEdit] = useState<RoleRow | 'new' | null>(null);
  const [form, setForm] = useState({ nameAr: '', discountLimitUsd: '0', dateWindowDaysBack: 0, dateWindowDaysForward: 0, perms: new Set<string>(), fields: new Set<string>() });
  const [del, setDel] = useState<RoleRow | null>(null);
  const open = (r: RoleRow | 'new') => {
    setEdit(r);
    setForm(r === 'new'
      ? { nameAr: '', discountLimitUsd: '0', dateWindowDaysBack: 0, dateWindowDaysForward: 0, perms: new Set(), fields: new Set() }
      : { nameAr: r.nameAr, discountLimitUsd: r.discountLimitUsd, dateWindowDaysBack: r.dateWindowDaysBack, dateWindowDaysForward: r.dateWindowDaysForward, perms: new Set(r.permissions.map((p) => `${p.module}:${p.action}`)), fields: new Set(r.fieldPermissions.map((x) => x.fieldKey)) });
  };
  const editableModules = MODULES.filter((m) => !['BACKUPS', 'AUDIT', 'RECYCLE_BIN'].includes(m));
  const toggle = (k: string) => setForm((f) => { const n = new Set(f.perms); if (n.has(k)) n.delete(k); else n.add(k); return { ...f, perms: n }; });
  const readOnly = edit !== 'new' && edit !== null && edit.isAdmin;
  return (
    <>
      {actor.isAdmin && <div className="mb-3"><Button onClick={() => open('new')}>+ دور مخصص</Button></div>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {roles.map((r) => (
          <Card key={r.id}>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-center justify-between">
                <p className="font-bold">{r.nameAr}</p>
                <div className="flex gap-1">{r.isAdmin && <Badge tone="amber">كل الصلاحيات</Badge>}{r.isSystem && <Badge tone="gray">أساسي</Badge>}</div>
              </div>
              <p className="text-xs text-muted-foreground">المستخدمون: <span className="num">{r._count.users}</span> · حد الخصم: <span className="num">${r.discountLimitUsd}</span></p>
              <p className="text-xs">رؤية: {r.fieldPermissions.map((x) => FIELD_LABEL_AR[x.fieldKey as keyof typeof FIELD_LABEL_AR]).join('، ') || '—'}</p>
              {actor.isAdmin && <div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => open(r)}>{r.isAdmin ? 'عرض' : 'تعديل الصلاحيات'}</Button>
                {!r.isSystem && <Button size="sm" variant="destructive" onClick={() => setDel(r)}>حذف</Button>}</div>}
            </CardContent>
          </Card>
        ))}
      </div>
      <Dialog wide open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={edit === 'new' ? 'دور مخصص جديد' : `صلاحيات: ${form.nameAr}`}
        footer={!readOnly && <Button loading={pending} onClick={async () => {
          const body = { nameAr: form.nameAr, discountLimitUsd: form.discountLimitUsd || '0', dateWindowDaysBack: form.dateWindowDaysBack, dateWindowDaysForward: form.dateWindowDaysForward,
            permissions: [...form.perms].map((k) => { const [module, action] = k.split(':'); return { module: module!, action: action! }; }), fields: [...form.fields],
            version: edit !== 'new' && edit ? edit.version : undefined };
          const ok = edit === 'new' ? await submit('POST', '/api/roles', body, { success: 'تم إنشاء الدور' }) : await submit('PUT', `/api/roles/${(edit as RoleRow).id}`, body, { success: 'تم حفظ الصلاحيات' });
          if (ok) { setEdit(null); router.refresh(); }
        }}>حفظ</Button>}>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="اسم الدور" required className="sm:col-span-2"><Input disabled={readOnly} value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} /></Field>
            <Field label="حد الخصم دون اعتماد ($)"><Input dir="ltr" disabled={readOnly} value={form.discountLimitUsd} onChange={(e) => setForm({ ...form, discountLimitUsd: e.target.value })} /></Field>
            <Field label="تعديل التاريخ (أيام للخلف/للأمام)">
              <div className="flex gap-1">
                <Input dir="ltr" type="number" min={0} disabled={readOnly} value={form.dateWindowDaysBack} onChange={(e) => setForm({ ...form, dateWindowDaysBack: Number(e.target.value) })} />
                <Input dir="ltr" type="number" min={0} disabled={readOnly} value={form.dateWindowDaysForward} onChange={(e) => setForm({ ...form, dateWindowDaysForward: Number(e.target.value) })} />
              </div>
            </Field>
          </div>
          <div className="overflow-x-auto rounded border">
            <table className="w-full text-sm">
              <thead className="bg-muted"><tr><th className="p-2 text-start">الوحدة</th>{ACTIONS.map((a) => <th key={a} className="p-2">{ACTION_LABEL_AR[a]}</th>)}</tr></thead>
              <tbody>
                {editableModules.map((m) => (
                  <tr key={m} className="border-t">
                    <td className="p-2 font-semibold">{MODULE_LABEL_AR[m]}</td>
                    {ACTIONS.map((a) => (
                      <td key={a} className="p-2 text-center">
                        <input type="checkbox" aria-label={`${MODULE_LABEL_AR[m]} ${ACTION_LABEL_AR[a]}`} disabled={readOnly} checked={readOnly || form.perms.has(`${m}:${a}`)} onChange={() => toggle(`${m}:${a}`)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <p className="mb-2 text-sm font-bold">صلاحيات الحقول</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {FIELD_KEYS.map((k) => (
                <Checkbox key={k} disabled={readOnly} checked={readOnly || form.fields.has(k)} label={FIELD_LABEL_AR[k]}
                  onChange={(v) => setForm((f) => { const n = new Set(f.fields); if (v) n.add(k); else n.delete(k); return { ...f, fields: n }; })} />
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">الميزانية اللحظية، تغيير التواريخ، الحذف النهائي، الاسترجاع، سجل العمليات الكامل، وإغلاق الفترات خاصة بالمدير ولا تُمنح إلا من المدير العام لكل مستخدم على حدة.</p>
        </div>
      </Dialog>
      <ConfirmDialog open={!!del} onOpenChange={(o) => !o && setDel(null)} destructive title="حذف الدور" message={`حذف الدور «${del?.nameAr}»؟`} loading={pending}
        onConfirm={async () => { if (del && (await submit('DELETE', `/api/roles/${del.id}`, undefined, { success: 'تم الحذف' }))) { setDel(null); router.refresh(); } }} />
      <ConflictDialog open={conflict} onReload={() => window.location.reload()} />
    </>
  );
}
