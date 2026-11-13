import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { setHoliday } from '@/services/settings.service';

export const POST = route({ schema: z.object({ date: zDate, name: z.string().max(80).nullable() }) }, async ({ actor, input }) => {
  await setHoliday(actor, input.date, input.name);
  return { ok: true };
});
