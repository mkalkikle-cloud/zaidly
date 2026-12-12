import Link from 'next/link';
import { Bell, Calculator, Camera, Clock, FileText, Gavel, KeyRound, MessageCircle, Package, Phone, Search, ShieldCheck, Ship, Star, Truck, Wallet } from 'lucide-react';
import { SectionTitle } from '@/ui/site/chrome';
import { siteCompany } from '@/ui/site/company';
import { ListingCard } from '@/ui/site/listing-card';
import { TrackBox } from '@/ui/site/track-box';
import { calculatorData, publicListings } from '@/services/website.service';
import { calculateQuote } from '@/domain/quote';
import { formatNumber } from '@/domain/money';

const STEPS = [
  { icon: Gavel, title: 'تختار ونزايدوا', text: 'نشتروا سيارتك من Copart أو IAAI بالسعر اللي نتفقوا عليه.' },
  { icon: Truck, title: 'السحب الداخلي', text: 'من ساحة المزاد لين مستودعنا في الميناء الأمريكي.' },
  { icon: Camera, title: 'الصور والأوراق', text: 'نصوروها ونرفعولك الصور والتايتل على حسابك.' },
  { icon: Package, title: 'تحميل الحاوية', text: 'تتربط وتتحمل في الحاوية بطريقة آمنة.' },
  { icon: Ship, title: 'الشحن البحري', text: 'من أمريكا لين ميناء الخمس، وتتابع موقعها.' },
  { icon: KeyRound, title: 'الاستلام في طرابلس', text: 'تجي تستلم سيارتك من عندنا.' },
];

const FEATURES = [
  { icon: Calculator, title: 'حاسبة تكلفة لين طرابلس', text: 'تختار الساحة وطريقة التحميل، وتطلعلك التكلفة كاملة بالدولار والدينار قبل ما تزايد.', href: '/calculator' },
  { icon: Clock, title: 'تتبع خطوة بخطوة', text: 'كل مرحلة بتاريخها وصورها من المزاد لين الخمس، ورابط تبعثه لأي حد.', href: '/track' },
  { icon: Wallet, title: 'حسابك وكشف حسابك', text: 'سياراتك والمدفوع والمتبقي على كل وحدة، وكشف حساب كامل في أي وقت.', href: '/portal' },
  { icon: Star, title: 'دورلي على سيارة', text: 'قول ميزانيتك وشن تبي، وفريقنا يبعثلك أحسن الخيارات من المزادات.', href: '/find-car' },
  { icon: ShieldCheck, title: 'رأي الخبير', text: 'نقولولك بصراحة إذا السيارة تصلح للسوق الليبي ولا لا، وعلاش.', href: '/find-car' },
  { icon: Ship, title: 'سيارات في الطريق', text: 'سيارات شريناها وهي في البحر، تحجزها قبل ما توصل.', href: '/market' },
  { icon: Bell, title: 'متابعة على واتساب', text: 'فريقنا يبعتلك رابط التتبع وأي تحديث على سيارتك.', href: '/track' },
  { icon: FileText, title: 'أوراقك في مكان واحد', text: 'الفواتير والإيصالات وكشف الحساب محفوظين عندنا وتطلبهم في أي وقت.', href: '/portal' },
];

const FAQ = [
  ['من وين تشروا السيارات؟', 'من مزاد Copart ومزاد IAAI في أمريكا. أنت تختار السيارة، ولا نختاروهالك على ميزانيتك.'],
  ['السيارات المضرورة تصلح؟', 'أغلب سيارات المزاد فيها ضرر. نقيموهالك بخبرتنا ونقولولك بصراحة إذا تستاهل وتصلح للسوق الليبي ولا لا.'],
  ['كيف نتابع سيارتي؟', 'من رابط التتبع اللي نبعتوهولك، ولا بالدخول لحسابك في الموقع برقم هاتفك.'],
  ['كيف ندفع؟', 'عربون أول، وبعدها الدفعات تتسجل في حسابك وكشف حسابك بالدولار والدينار.'],
];

export default async function HomePage() {
  const [company, { pricing, lydPerUsd }, listings] = await Promise.all([siteCompany(), calculatorData(), publicListings()]);
  const exIdx = Math.max(0, pricing.yards.findIndex((y) => y.state === 'GA' && y.name === 'Atlanta East' && y.towUsd !== null));
  const ex = calculateQuote(pricing, { auction: 'COPART', bidUsd: '6500', yardIndex: exIdx, load: 4, lydPerUsd });
  const exRows: Array<[string, string | null]> = [['سعر المزايدة', ex.bidUsd], ['رسوم المزاد (Copart)', ex.feesUsd], [`السحب من ساحة ${ex.yard.name}`, ex.towUsd], ['الشحن لين الخمس (رباعي)', ex.oceanUsd], ['عمولة الحوالة', ex.transferUsd], ['خدمة زايدلي', ex.serviceUsd]];
  return (
    <>
      <section className="overflow-hidden bg-brand-blue text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-8 px-4 pb-10 pt-12">
          <div className="min-w-0 flex-[1_1_440px]">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold"><span className="num">Copart · IAAI</span> — من المزاد لين ميناء الخمس</p>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight sm:text-5xl">سيارتك من مزادات أمريكا<br /><span className="text-brand-yellow">نجيبوها لي عندك</span></h1>
            <p className="mt-4 max-w-xl text-lg text-blue-50">تختار السيارة، نزايدولك عليها، نشحنوها، وتتابعها خطوة بخطوة من موبايلك لين تستلمها في طرابلس. ونساعدوك بخبرتنا تعرف إذا تصلح للسوق الليبي ولا لا.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/calculator" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-yellow px-6 font-bold text-slate-900 hover:brightness-95"><Calculator className="h-5 w-5" aria-hidden /> احسب التكلفة لين طرابلس</Link>
              <Link href="/find-car" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/40 bg-white/10 px-6 font-bold hover:bg-white/20"><Search className="h-5 w-5" aria-hidden /> دورلي على سيارة</Link>
            </div>
          </div>
          <div className="min-w-0 flex-[1_1_380px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/car-cutout.webp" alt="سيارة زايدلي" className="w-full drop-shadow-2xl" />
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-10"><TrackBox /></div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-14">
        <SectionTitle title="رحلة سيارتك معانا" sub="ست خطوات، وكل خطوة تشوفها بتاريخها وصورها" />
        <div className="mt-7 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr))]">
          {STEPS.map((s, i) => (
            <div key={s.title} className="flex flex-col gap-2.5 rounded-2xl border bg-white p-5">
              <div className="flex items-center justify-between"><span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-brand-blue/10 text-brand-blue"><s.icon className="h-6 w-6" aria-hidden /></span><span className="num text-2xl font-extrabold text-slate-200">0{i + 1}</span></div>
              <h3 className="text-lg font-bold text-brand-navy">{s.title}</h3>
              <p className="text-sm text-slate-600">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-14">
        <SectionTitle title="شن يميز زايدلي" sub="مش بس نجيبوها: منظومة كاملة تخليك عارف وين فلوسك ووين سيارتك" />
        <div className="mt-7 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(250px,100%),1fr))]">
          {FEATURES.map((f) => (
            <Link key={f.title} href={f.href} className="flex flex-col gap-2 rounded-2xl border bg-white p-5 hover:border-brand-blue">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-yellow text-slate-900"><f.icon className="h-5 w-5" aria-hidden /></span>
              <h3 className="mt-1 font-bold text-brand-navy">{f.title}</h3>
              <p className="text-sm text-slate-600">{f.text}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-14">
        <div className="flex flex-wrap items-center gap-8 rounded-3xl bg-brand-navy p-8 text-white sm:p-10">
          <div className="min-w-0 flex-[1_1_360px]">
            <h2 className="text-3xl font-extrabold leading-snug">اعرف التكلفة الحقيقية<br /><span className="text-brand-yellow">قبل ما تزايد</span></h2>
            <p className="mt-3 text-slate-300">سعر المزاد ورسومه، والسحب من أكثر من {Math.floor(pricing.yards.length / 50) * 50} ساحة Copart، والشحن لين الخمس، وعمولة الحوالة، وخدمتنا: كلها في حساب واحد بالدولار والدينار.</p>
            <Link href="/calculator" className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-yellow px-6 font-bold text-slate-900"><Calculator className="h-5 w-5" aria-hidden /> افتح الحاسبة</Link>
          </div>
          <div className="min-w-0 flex-[1_1_340px] rounded-2xl bg-white p-6 text-slate-900">
            <p className="mb-1 text-sm font-bold text-brand-blue">مثال: سيارة بـ $6,500 · Copart {ex.yard.name}</p>
            {exRows.map(([l, v]) => <div key={l} className="flex justify-between border-b py-2.5 text-[15px]"><span className="text-slate-600">{l}</span><span className="num font-bold">${formatNumber(v ?? '0', 0)}</span></div>)}
            <div className="flex justify-between pt-3 text-lg font-extrabold text-brand-navy"><span>الإجمالي لين طرابلس</span><span className="num">${formatNumber(ex.totalUsd ?? '0', 0)}</span></div>
          </div>
        </div>
      </section>

      {listings.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <SectionTitle title="سيارات في السوق" sub="احجزها وهي في البحر، ولا استلم اللي وصلت" />
            <Link href="/market" className="inline-flex min-h-11 items-center rounded-xl border bg-white px-5 font-bold text-brand-navy">كل السيارات</Link>
          </div>
          <div className="mt-6 grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(280px,100%),1fr))]">{listings.slice(0, 3).map((l) => <ListingCard key={l.id} l={l} compact />)}</div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 pt-14">
        <SectionTitle title="أسئلة تتكرر" />
        <div className="mt-6 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr))]">
          {FAQ.map(([q, a]) => <div key={q} className="rounded-2xl border bg-white p-5"><h3 className="font-bold text-brand-navy">{q}</h3><p className="mt-1.5 text-sm text-slate-600">{a}</p></div>)}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-14">
        <div className="flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-brand-yellow p-8">
          <div><h2 className="text-2xl font-extrabold text-slate-900">عندك سيارة في بالك؟</h2><p className="mt-1 text-slate-800">ابعتلنا رابطها أو رقم اللوت على واتساب، ونردولك بالتكلفة ورأينا فيها.</p></div>
          <div className="flex flex-wrap gap-3">
            <a href={company.whatsappUrl} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-blue px-6 font-bold text-white"><MessageCircle className="h-5 w-5" aria-hidden /> ابعت على واتساب</a>
            {company.phones.map((p) => <a key={p} href={`tel:${p}`} className="num inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 font-bold text-slate-900"><Phone className="h-5 w-5" aria-hidden /> {p}</a>)}
          </div>
        </div>
      </section>
    </>
  );
}
