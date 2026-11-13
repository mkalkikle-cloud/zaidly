import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { changeOwnPassword } from '@/services/auth.service';

export const POST = route({ allowPending: true, schema: z.object({ current: z.string().min(1), next: z.string().min(1).max(128) }) }, async ({ actor, input }) => {
  await changeOwnPassword(actor, input.current, input.next);
  return { ok: true };
});
