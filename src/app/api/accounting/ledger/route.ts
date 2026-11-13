import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { generalLedger } from '@/services/accounting/accounting.service';

export const GET = route({ schema: z.object({ accountId: z.string().uuid(), from: zDate.optional(), to: zDate.optional() }) }, async ({ actor, input }) => generalLedger(actor, input.accountId, input));
