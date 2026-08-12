import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED = ['/account', '/business-panel'];
const SESSION_COOKIE = 'randvy_session';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const needsAuth = PROTECTED.some((p) => pathname.startsWith(p));
  if (!needsAuth) return NextResponse.next();

  const hasSession = req.cookies.get(SESSION_COOKIE)?.value === '1';
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/account/:path*', '/business-panel/:path*'],
};
