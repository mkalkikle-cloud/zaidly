import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { lookupByVin } from '@/services/tracking.service';
import { requestMeta } from '@/lib/session';

export const POST = route({ public: true, schema: z.object({ vin: z.string().trim().max(20), last4: z.string().trim().max(4) }) }, async ({ input }) => {
  const { ip } = await requestMeta();
  return { token: await lookupByVin(input.vin, input.last4, ip) };
});
