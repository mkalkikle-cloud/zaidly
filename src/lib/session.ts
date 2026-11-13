import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { validateSession } from '@/services/auth.service';
import { loadActor, type Actor } from '@/services/actor';

export const SESSION_COOKIE = 'fc_session';

export async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function requestMeta(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null;
  return { ip, userAgent: h.get('user-agent') };
}

/** For server components: returns the actor or redirects to login. */
export async function requireActorPage(): Promise<Actor> {
  const token = await getSessionToken();
  const s = await validateSession(token);
  if (!s) redirect('/login');
  if (!s.twoFactorOk) redirect('/login/2fa');
  if (s.mustChangePassword) redirect('/change-password');
  const meta = await requestMeta();
  return loadActor(s.userId, { ...meta, sessionId: s.sessionId });
}

export async function optionalActor(): Promise<Actor | null> {
  const s = await validateSession(await getSessionToken());
  if (!s || !s.twoFactorOk || s.mustChangePassword) return null;
  return loadActor(s.userId, { ...(await requestMeta()), sessionId: s.sessionId });
}
