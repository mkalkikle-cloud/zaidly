import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zReason } from '@/lib/validators';
import { changeBusinessDate } from '@/services/recycle-bin.service';

export const POST = route({ schema: z.object({ entityType: z.string().max(40), entityId: z.string().uuid(), newDate: zDate, reason: zReason }) }, async ({ actor, input }) => {
  await changeBusinessDate(actor, input.entityType, input.entityId, input.newDate, input.reason);
  return { ok: true };
});
