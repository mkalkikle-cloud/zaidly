import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { Errors } from '@/lib/errors';
import { currentPortalSession } from '@/lib/portal-session';
import { changePortalPassword } from '@/services/portal.service';

const schema = z.object({ current: z.string().min(1).max(128), next: z.string().min(1).max(128) });

export const POST = route({ public: true, schema }, async ({ input }) => {
  const s = await currentPortalSession();
  if (!s) throw Errors.unauthenticated();
  await changePortalPassword(s, input.current, input.next);
  return { ok: true };
});
