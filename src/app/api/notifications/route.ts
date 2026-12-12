import { after } from 'next/server';
import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { listNotifications, markRead } from '@/services/notification.service';
import { maybeRunScheduledJobs } from '@/services/jobs-runner';

export const GET = route({}, async ({ actor }) => {
  // No worker on Vercel: the staff app's notification polling keeps the alerts running (D-48).
  if (process.env.VERCEL) after(() => maybeRunScheduledJobs().catch((e) => console.error('[jobs]', e)));
  return listNotifications(actor.userId);
});
export const POST = route({ schema: z.object({ ids: z.union([z.literal('all'), z.array(z.string().uuid()).max(200)]) }) }, async ({ actor, input }) => {
  await markRead(actor.userId, input.ids);
  return { ok: true };
});
