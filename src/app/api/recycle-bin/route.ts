import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zReason } from '@/lib/validators';
import { listBin, purge, restore, softDelete } from '@/services/recycle-bin.service';

export const GET = route({}, async ({ actor }) => listBin(actor));
export const POST = route({ idempotent: false, schema: z.discriminatedUnion('op', [
  z.object({ op: z.literal('delete'), entityType: z.string().max(40), entityId: z.string().uuid(), reason: zReason, unlinkCars: z.boolean().optional() }),
  z.object({ op: z.literal('restore'), binId: z.string().uuid() }),
  z.object({ op: z.literal('purge'), binId: z.string().uuid(), confirmation: z.string().max(40) }),
]) }, async ({ actor, input }) => {
  if (input.op === 'delete') return softDelete(actor, input.entityType, input.entityId, input.reason, { unlinkCars: input.unlinkCars });
  if (input.op === 'restore') { await restore(actor, input.binId); return { ok: true }; }
  await purge(actor, input.binId, input.confirmation);
  return { ok: true };
});
