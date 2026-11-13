import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zReason } from '@/lib/validators';
import { closePeriod, closeYear, listPeriods, reopenPeriod } from '@/services/accounting/accounting.service';
import { requirePermission } from '@/services/actor';

export const GET = route({}, async ({ actor }) => { requirePermission(actor, 'ACCOUNTING', 'view'); return listPeriods(); });
export const POST = route({ schema: z.discriminatedUnion('op', [
  z.object({ op: z.literal('close'), year: z.number().int(), month: z.number().int().min(1).max(12) }),
  z.object({ op: z.literal('reopen'), year: z.number().int(), month: z.number().int().min(1).max(12), reason: zReason }),
  z.object({ op: z.literal('closeYear'), year: z.number().int() }),
]) }, async ({ actor, input }) => (input.op === 'close' ? closePeriod(actor, input.year, input.month) : input.op === 'reopen' ? reopenPeriod(actor, input.year, input.month, input.reason) : closeYear(actor, input.year)));
