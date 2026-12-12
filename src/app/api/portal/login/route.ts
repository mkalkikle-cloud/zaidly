import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { requestMeta } from '@/lib/session';
import { setPortalCookie } from '@/lib/portal-session';
import { portalLogin } from '@/services/portal.service';

const schema = z.object({ phone: z.string().trim().min(7).max(20), password: z.string().min(1).max(128) });

export const POST = route({ public: true, schema }, async ({ input }) => {
  const meta = await requestMeta();
  const r = await portalLogin({ ...input, ...meta });
  await setPortalCookie(r.token, r.expiresAt);
  return { ok: true };
});
