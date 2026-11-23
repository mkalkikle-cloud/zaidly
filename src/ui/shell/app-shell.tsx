'use client';
/* eslint-disable @next/next/no-img-element -- static brand logos in /public, no optimisation needed */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import * as Icons from 'lucide-react';
import { Bell, LogOut, Menu, WifiOff, X, KeyRound } from 'lucide-react';
import * as DM from '@radix-ui/react-dropdown-menu';
import { NAV, NAV_GROUPS } from '../nav';
import { useActor } from '../lib/actor-context';
import { useOnline, CONFLICT_EVENT } from '../lib/hooks';
import { ConflictDialog } from '../components/dialog';
import { cn } from '../lib/cn';
import { api } from '../lib/api-client';
import { formatDateTime } from '@/domain/dates';

function Icon({ name, className }: { name: string; className?: string }) {
  const C = (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[name] ?? Icons.Circle;
  return <C className={className} />;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const actor = useActor();
  const pathname = usePathname();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const items = NAV.filter((n) => (!n.perm || actor.perms.includes(n.perm)) && (!n.cap || actor.caps.includes(n.cap)) && (!n.admin || actor.isAdmin));
  const groups = Object.keys(NAV_GROUPS);
  return (
    <div className="flex min-h-screen">
      <aside className={cn('fixed inset-y-0 right-0 z-40 w-64 overflow-y-auto border-l border-brand-blue-dark bg-brand-blue text-white transition-transform lg:static lg:translate-x-0', open ? 'translate-x-0' : 'translate-x-full')}>
        <div className="flex items-center justify-between p-4">
          <Link href="/dashboard" aria-label="زايدلي — الرئيسية"><img src="/brand/logo-ar-white.png" alt="زايدلي" className="h-[4.5rem] w-auto" /></Link>
          <button className="lg:hidden" onClick={() => setOpen(false)} aria-label="إغلاق القائمة"><X className="h-5 w-5" /></button>
        </div>
        <nav className="space-y-4 px-2 pb-6">
          {groups.map((g) => {
            const gi = items.filter((i) => i.group === g);
            if (!gi.length) return null;
            return (
              <div key={g}>
                {NAV_GROUPS[g] && <p className="px-3 pb-1 text-xs text-white/70">{NAV_GROUPS[g]}</p>}
                {gi.map((i) => {
                  const active = pathname === i.href || pathname.startsWith(i.href + '/');
                  return (
                    <Link key={i.href} href={i.href} className={cn('flex items-center gap-2 rounded-md px-3 py-2 text-sm', active ? 'bg-brand-yellow font-semibold text-brand-navy' : 'hover:bg-white/10')}>
                      <Icon name={i.icon} className="h-4 w-4" />{i.label}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b bg-white/95 px-4 backdrop-blur">
          <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="فتح القائمة"><Menu className="h-5 w-5" /></button>
          <div className="flex-1" />
          <NotificationBell />
          <UserMenu />
        </header>
        {!online && (
          <div role="alert" className="flex items-center gap-2 bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-900">
            <WifiOff className="h-4 w-4" /> لا يوجد اتصال بالإنترنت. لن يتم فقدان ما تكتبه — سيتم الحفظ عند عودة الاتصال وإعادة المحاولة.
          </div>
        )}
        <main className="brand-bg min-w-0 flex-1 p-4 lg:p-6">{children}</main>
        <ConflictHost />
      </div>
    </div>
  );
}

function UserMenu() {
  const actor = useActor();
  const router = useRouter();
  return (
    <DM.Root dir="rtl">
      <DM.Trigger className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent">
        <span className="font-semibold">{actor.fullName}</span>
        <span className="hidden text-xs text-muted-foreground sm:inline">({actor.roleNameAr})</span>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" className="z-50 min-w-48 rounded-md border bg-background p-1 shadow-lg">
          <DM.Item className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm outline-none hover:bg-accent" onSelect={() => router.push('/account')}>
            <KeyRound className="h-4 w-4" />حسابي والأمان
          </DM.Item>
          <DM.Item className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm text-red-700 outline-none hover:bg-accent" onSelect={async () => {
            await api('POST', '/api/auth/logout').catch(() => undefined);
            router.replace('/login');
            router.refresh();
          }}>
            <LogOut className="h-4 w-4" />تسجيل الخروج
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

interface Notif { id: string; titleAr: string; bodyAr: string; readAt: string | null; createdAt: string; entityType: string | null; entityId: string | null }
const ENTITY_HREF: Record<string, (id: string) => string> = {
  Order: (id) => `/orders/${id}`, Container: (id) => `/containers/${id}`, Discount: () => '/discounts?status=PENDING', Customer: (id) => `/customers/${id}`,
  Backup: () => '/backups', User: () => '/users',
};

function NotificationBell() {
  const router = useRouter();
  const [data, setData] = useState<{ items: Notif[]; unread: number }>({ items: [], unread: 0 });
  const load = () => api<{ items: Notif[]; unread: number }>('GET', '/api/notifications').then(setData).catch(() => undefined);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);
  return (
    <DM.Root dir="rtl" onOpenChange={(o) => { if (o) load(); }}>
      <DM.Trigger className="relative rounded-md p-2 hover:bg-accent" aria-label="التنبيهات">
        <Bell className="h-5 w-5" />
        {data.unread > 0 && <span className="num absolute -top-0.5 -left-0.5 rounded-full bg-primary px-1.5 text-[10px] font-bold text-white">{data.unread}</span>}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" className="z-50 max-h-[70vh] w-80 overflow-y-auto rounded-md border bg-background p-1 shadow-lg">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-sm font-bold">التنبيهات</span>
            {data.unread > 0 && <button className="text-xs text-primary" onClick={async () => { await api('POST', '/api/notifications', { ids: 'all' }); load(); }}>تعليم الكل كمقروء</button>}
          </div>
          {data.items.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">لا توجد تنبيهات</p>}
          {data.items.map((n) => (
            <DM.Item key={n.id} className={cn('cursor-pointer rounded px-2 py-2 text-sm outline-none hover:bg-accent', !n.readAt && 'bg-red-50')} onSelect={async () => {
              await api('POST', '/api/notifications', { ids: [n.id] }).catch(() => undefined);
              const h = n.entityType && n.entityId ? ENTITY_HREF[n.entityType]?.(n.entityId) : undefined;
              if (h) router.push(h);
              load();
            }}>
              <p className="font-semibold">{n.titleAr}</p>
              <p className="text-xs text-muted-foreground">{n.bodyAr}</p>
              <p className="num text-[10px] text-muted-foreground">{formatDateTime(new Date(n.createdAt))}</p>
            </DM.Item>
          ))}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

/** One conflict dialog for every form: opened by useSubmit when a save hits a newer version. */
function ConflictHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(CONFLICT_EVENT, on);
    return () => window.removeEventListener(CONFLICT_EVENT, on);
  }, []);
  return <ConflictDialog open={open} onReload={() => window.location.reload()} />;
}
