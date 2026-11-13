import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { verifyTwoFactor } from '@/services/auth.service';
import { getSessionToken } from '@/lib/session';
import { Errors } from '@/lib/errors';

export const POST = route({ public: true, schema: z.object({ code: z.string().trim().min(6).max(8) }) }, async ({ input }) => {
  const token = await getSessionToken();
  if (!token) throw Errors.unauthenticated();
  await verifyTwoFactor(token, input.code);
  return { ok: true };
});
