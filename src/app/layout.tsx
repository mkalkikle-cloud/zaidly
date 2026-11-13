import type { Metadata, Viewport } from 'next';
import '@fontsource/cairo/arabic-400.css';
import '@fontsource/cairo/arabic-600.css';
import '@fontsource/cairo/arabic-700.css';
import '@fontsource/cairo/latin-400.css';
import '@fontsource/cairo/latin-700.css';
import './globals.css';
import { Toaster } from 'sonner';

export const metadata: Metadata = {
  title: 'فورزا كارز — نظام الإدارة',
  description: 'نظام إدارة استيراد السيارات — فورزا كارز',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        {children}
        <Toaster dir="rtl" richColors position="top-center" />
      </body>
    </html>
  );
}
