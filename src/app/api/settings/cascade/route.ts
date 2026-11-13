import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { setCascade } from '@/services/settings.service';

export const POST = route({ schema: z.object({ containerStatusId: z.string().uuid(), carStatusId: z.string().uuid().nullable() }) }, async ({ actor, input }) => {
  await setCascade(actor, input.containerStatusId, input.carStatusId);
  return { ok: true };
});
