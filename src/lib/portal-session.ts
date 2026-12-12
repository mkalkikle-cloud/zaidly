import 'server-only';
import { cookies } from 'next/headers';
import { PORTAL_COOKIE, validatePortalSession, type PortalSession } from '@/services/portal.service';

/** Customer portal cookie — separate from the staff session cookie (D-44). */
export async function setPortalCookie(token: string, expiresAt: Date) {
  (await cookies()).set(PORTAL_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', expires: expiresAt });
}

export async function clearPortalCookie() {
  (await cookies()).delete(PORTAL_COOKIE);
}

export async function portalToken(): Promise<string | undefined> {
  return (await cookies()).get(PORTAL_COOKIE)?.value;
}

export async function currentPortalSession(): Promise<PortalSession | null> {
  return validatePortalSession(await portalToken());
}
