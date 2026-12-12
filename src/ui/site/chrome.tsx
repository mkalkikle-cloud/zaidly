import Link from 'next/link';
import { Calculator, Car, MapPin, MessageCircle, Phone, Search, ShipWheel, User, Mail } from 'lucide-react';
import type { SiteCompany } from './company';

const NAV = [
  { href: '/', label: 'الرئيسية' },
  { href: '/calculator', label: 'حاسبة التكلفة' },
  { href: '/market', label: 'سوق السيارات' },
  { href: '/find-car', label: 'دورلي على سيارة' },
  { href: '/track', label: 'تتبع شحنتك' },
];

export function SiteHeader({ company }: { company: SiteCompany }) {
  return (
    <header>
      <div className="bg-brand-navy text-sm text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2">
          {company.address && <p className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-brand-yellow" aria-hidden /> {company.address}</p>}
          <p className="flex items-center gap-3">
            <Phone className="h-4 w-4 text-brand-yellow" aria-hidden />
            {company.phones.map((p) => <a key={p} href={`tel:${p}`} className="num font-semibold text-white hover:text-brand-yellow">{p}</a>)}
          </p>
        </div>
      </div>
      <div className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" aria-label="زايدلي — الرئيسية">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-ar-color.png" alt="زايدلي — لمزادات السيارات العالمية" className="h-12 w-auto" />
          </Link>
          <nav className="order-last -mx-1 flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap text-[15px] md:order-none md:mx-0 md:w-auto md:flex-wrap" aria-label="القائمة الرئيسية">
            {NAV.map((n) => <Link key={n.href} href={n.href} className="rounded-lg px-3 py-2 font-medium text-slate-800 hover:bg-brand-blue/10 hover:text-brand-blue">{n.label}</Link>)}
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/portal" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold text-brand-navy hover:bg-slate-50"><User className="h-4 w-4" aria-hidden /> حسابي</Link>
            <a href={company.whatsappUrl} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-yellow px-4 text-sm font-bold text-slate-900 hover:brightness-95"><MessageCircle className="h-4 w-4" aria-hidden /> واتساب</a>
          </div>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ company }: { company: SiteCompany }) {
  const links = [['/calculator', 'حاسبة التكلفة', Calculator], ['/market', 'سوق السيارات', Car], ['/find-car', 'دورلي على سيارة', Search], ['/track', 'تتبع شحنتك', ShipWheel], ['/portal', 'حسابي', User]] as const;
  return (
    <footer className="mt-16 bg-brand-navy text-slate-200">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-ar-white.png" alt="زايدلي" className="h-16 w-auto" />
          <p className="mt-3 text-sm text-slate-300">نجيبولك سيارتك من مزادات أمريكا لين طرابلس، ونساعدوك بخبرتنا تختار اللي يصلح للسوق الليبي.</p>
        </div>
        <div>
          <p className="mb-3 font-bold text-white">المنظومة</p>
          <ul className="space-y-2 text-sm">{links.map(([h, l, I]) => <li key={h}><Link href={h} className="inline-flex items-center gap-2 text-slate-300 hover:text-brand-yellow"><I className="h-4 w-4" aria-hidden />{l}</Link></li>)}</ul>
        </div>
        <div>
          <p className="mb-3 font-bold text-white">المزادات اللي نشتغلوا عليها</p>
          <p className="num text-right font-bold text-white">Copart · IAAI</p>
          <p className="mt-2 text-sm text-slate-300">الشحن من موانئ أمريكا لين ميناء الخمس.</p>
        </div>
        <div>
          <p className="mb-3 font-bold text-white">تواصل معانا</p>
          <ul className="space-y-2 text-sm">
            {company.phones.map((p) => <li key={p}><a href={`tel:${p}`} className="inline-flex items-center gap-2 hover:text-brand-yellow"><Phone className="h-4 w-4 text-brand-yellow" aria-hidden /><span className="num">{p}</span></a></li>)}
            {company.email && <li><a href={`mailto:${company.email}`} className="inline-flex items-center gap-2 hover:text-brand-yellow"><Mail className="h-4 w-4 text-brand-yellow" aria-hidden /><span className="num">{company.email}</span></a></li>}
            {company.address && <li className="inline-flex items-center gap-2"><MapPin className="h-4 w-4 text-brand-yellow" aria-hidden />{company.address}</li>}
          </ul>
        </div>
      </div>
      <p className="border-t border-white/10 px-4 py-4 text-center text-xs text-slate-400">© {new Date().getFullYear()} زايدلي <bdi dir="ltr">+LY</bdi></p>
    </footer>
  );
}

export function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div>
      <h2 className="text-2xl font-extrabold leading-snug text-brand-navy sm:text-3xl">{title}</h2>
      {sub && <p className="mt-1.5 text-slate-600">{sub}</p>}
    </div>
  );
}
