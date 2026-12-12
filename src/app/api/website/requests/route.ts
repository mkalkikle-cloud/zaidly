import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { listWebRequests } from '@/services/website.service';

const schema = z.object({
  status: z.enum(['NEW', 'CONTACTED', 'CLOSED']).optional(),
  kind: z.enum(['CALCULATOR', 'FIND_CAR', 'LISTING', 'CONTACT']).optional(),
  q: z.string().trim().max(80).optional(),
});
export const GET = route({ schema }, async ({ actor, input }) => listWebRequests(actor, input));
