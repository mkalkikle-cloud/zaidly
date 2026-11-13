import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { listNotifications, markRead } from '@/services/notification.service';

export const GET = route({}, async ({ actor }) => listNotifications(actor.userId));
export const POST = route({ schema: z.object({ ids: z.union([z.literal('all'), z.array(z.string().uuid()).max(200)]) }) }, async ({ actor, input }) => {
  await markRead(actor.userId, input.ids);
  return { ok: true };
});
