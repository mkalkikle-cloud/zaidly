import { route } from '@/lib/api';
import { clearPortalCookie, portalToken } from '@/lib/portal-session';
import { portalLogout } from '@/services/portal.service';

export const POST = route({ public: true }, async () => {
  await portalLogout(await portalToken());
  await clearPortalCookie();
  return { ok: true };
});
