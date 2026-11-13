import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zMoney } from '@/lib/validators';
import { postPayroll, preparePayroll } from '@/services/employees.service';

export const POST = route({ idempotent: true, schema: z.discriminatedUnion('op', [
  z.object({ op: z.literal('prepare'), year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12), businessDate: zDate, recoveries: z.record(z.string().uuid(), zMoney).optional() }),
  z.object({ op: z.literal('post'), runId: z.string().uuid() }),
]) }, async ({ actor, input }) => (input.op === 'prepare' ? preparePayroll(actor, input.year, input.month, input.businessDate, input.recoveries) : postPayroll(actor, input.runId)));
