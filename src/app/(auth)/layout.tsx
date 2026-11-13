export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 to-red-900 p-4">
      <div className="w-full max-w-md rounded-xl bg-background p-6 shadow-2xl">
        <div className="mb-5 text-center">
          <p className="text-2xl font-bold text-primary">فورزا كارز</p>
          <p className="text-xs text-muted-foreground">نظام إدارة استيراد السيارات</p>
        </div>
        {children}
      </div>
    </main>
  );
}
