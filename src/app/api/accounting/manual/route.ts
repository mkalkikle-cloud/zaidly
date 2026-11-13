import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zMoney, zRate, zReason } from '@/lib/validators';
import { createManualEntry, reverseManualEntry } from '@/services/accounting/accounting.service';

const line = z.object({
  accountId: z.string().uuid(), debit: zMoney.optional(), credit: zMoney.optional(), currency: z.enum(['USD', 'LYD']), amountOriginal: zMoney.optional(), rate: zRate,
  customerId: z.string().uuid().optional().nullable(), supplierId: z.string().uuid().optional().nullable(), orderId: z.string().uuid().optional().nullable(), employeeId: z.string().uuid().optional().nullable(),
  cashAccountId: z.string().uuid().optional().nullable(), memo: z.string().max(200).optional().nullable(),
});
export const POST = route({ idempotent: true, schema: z.discriminatedUnion('op', [
  z.object({ op: z.literal('create'), businessDate: zDate, descriptionAr: z.string().trim().min(2).max(300), lines: z.array(line).min(2).max(50) }),
  z.object({ op: z.literal('reverse'), sourceId: z.string().uuid(), reason: zReason }),
]) }, async ({ actor, input }) => (input.op === 'create' ? createManualEntry(actor, input) : reverseManualEntry(actor, input.sourceId, input.reason)));
