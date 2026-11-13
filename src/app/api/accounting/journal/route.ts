import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { journal } from '@/services/accounting/accounting.service';

export const GET = route({ schema: z.object({ from: zDate.optional(), to: zDate.optional(), sourceType: z.string().max(30).optional(), q: z.string().max(60).optional(), includeReversals: z.coerce.boolean().optional(), page: z.coerce.number().optional() }) },
  async ({ actor, input }) => journal(actor, input));
