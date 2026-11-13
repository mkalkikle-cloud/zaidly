import { route } from '@/lib/api';
import { logout } from '@/services/auth.service';
import { clearSessionCookie, getSessionToken, optionalActor } from '@/lib/session';

export const POST = route({ public: true }, async () => {
  const token = await getSessionToken();
  if (token) await logout(token, await optionalActor().catch(() => null));
  await clearSessionCookie();
  return { ok: true };
});
