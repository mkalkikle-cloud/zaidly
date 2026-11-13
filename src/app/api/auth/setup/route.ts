import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { setupSuperAdmin, login } from '@/services/auth.service';
import { requestMeta, setSessionCookie } from '@/lib/session';

const schema = z.object({ username: z.string().trim().min(3).max(32), fullName: z.string().trim().min(2).max(100), password: z.string().min(1).max(128) });

export const POST = route({ public: true, schema }, async ({ input }) => {
  const meta = await requestMeta();
  await setupSuperAdmin({ ...input, ...meta });
  const r = await login({ username: input.username, password: input.password, ...meta });
  await setSessionCookie(r.token, r.expiresAt);
  return { ok: true };
});
