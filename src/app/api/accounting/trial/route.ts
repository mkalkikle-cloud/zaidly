import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { trialBalance } from '@/services/accounting/engine';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/services/actor';

export const GET = route({ schema: z.object({ from: zDate.optional(), to: zDate.optional() }) }, async ({ actor, input }) => {
  requirePermission(actor, 'ACCOUNTING', 'view');
  return trialBalance(prisma, input);
});
