import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { confirmTotpEnrollment, disableTotp } from '@/services/auth.service';

export const POST = route({ schema: z.object({ code: z.string().trim().min(6).max(8) }) }, async ({ actor, input }) => {
  await confirmTotpEnrollment(actor, input.code);
  return { ok: true };
});
export const DELETE = route({}, async ({ actor }) => {
  await disableTotp(actor, actor.userId);
  return { ok: true };
});
