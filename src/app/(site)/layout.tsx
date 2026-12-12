import type { Metadata } from 'next';
import '@fontsource/alexandria/arabic-400.css';
import '@fontsource/alexandria/arabic-600.css';
import '@fontsource/alexandria/arabic-800.css';
import '@fontsource/alexandria/latin-400.css';
import '@fontsource/alexandria/latin-700.css';
import { SiteFooter, SiteHeader } from '@/ui/site/chrome';
import { siteCompany } from '@/ui/site/company';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: { default: 'زايدلي — لمزادات السيارات العالمية', template: '%s — زايدلي' },
  description: 'نجيبولك سيارتك من مزادات أمريكا (Copart وIAAI) لين طرابلس: حاسبة تكلفة، تتبع الشحنة، وسيارات في الطريق.',
};

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const company = await siteCompany();
  return (
    <div className="site min-h-screen bg-[#F5F6FB] text-slate-900" style={{ fontFamily: "'Alexandria', 'Cairo', Tahoma, sans-serif" }}>
      <SiteHeader company={company} />
      <main>{children}</main>
      <SiteFooter company={company} />
    </div>
  );
}
