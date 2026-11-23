/* eslint-disable @next/next/no-img-element */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-brand-blue p-4">
      {/* Brand identity background: the +LY car photo under a blue wash so the form stays readable */}
      <img src="/brand/car.webp" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover object-center" />
      <div className="absolute inset-0 bg-gradient-to-t from-brand-blue/95 via-brand-blue/60 to-brand-blue/20" aria-hidden />
      <div className="relative w-full max-w-md rounded-2xl border-t-4 border-brand-yellow bg-white/95 p-6 shadow-2xl backdrop-blur">
        <div className="mb-5 flex flex-col items-center text-center">
          <img src="/brand/logo-ar-color.png" alt="زايدلي — لمزادات السيارات العالمية" className="h-24 w-auto" />
          <p className="mt-1 text-xs text-muted-foreground">نظام إدارة استيراد السيارات</p>
        </div>
        {children}
      </div>
    </main>
  );
}
