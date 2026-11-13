import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'تتبع سيارتك — فورزا كارز', robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } } };

export default function TrackLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-slate-100">{children}</div>;
}
