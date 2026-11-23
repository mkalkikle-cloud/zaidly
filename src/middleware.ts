import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC = [/^\/login/, /^\/setup/, /^\/track/, /^\/api\/auth\//, /^\/api\/track/, /^\/api\/health/, /^\/_next\//, /^\/favicon/, /^\/brand\//, /^\/icon\.png/, /^\/apple-icon\.png/, /^\/robots\.txt/, /^\/api\/internal\//];

export function middleware(req: NextRequest) {
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(':')[0];
  const trackDomain = process.env.TRACK_DOMAIN;
  const { pathname } = req.nextUrl;

  // Customer tracking domain only serves the tracking page (never the staff app).
  if (trackDomain && host === trackDomain) {
    if (pathname.startsWith('/_next') || pathname.startsWith('/brand/') || pathname.startsWith('/api/track') || pathname.startsWith('/track') || pathname === '/robots.txt') return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = pathname === '/' ? '/track' : `/track${pathname}`;
    return NextResponse.rewrite(url);
  }

  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  if (!req.cookies.get('fc_session')) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'يجب تسجيل الدخول أولاً.' } }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
