import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zMoney, zPositiveMoney } from '@/lib/validators';
import { listTransfers, saveTransfer } from '@/services/treasury.service';
import { requirePermission } from '@/services/actor';

export const GET = route({}, async ({ actor }) => {
  requirePermission(actor, 'TREASURY', 'view');
  return listTransfers();
});
export const POST = route({
  idempotent: true,
  schema: z.object({
    id: z.string().uuid().optional(), version: z.number().int().optional(), fromCashAccountId: z.string().uuid(), toCashAccountId: z.string().uuid(), businessDate: zDate,
    fromAmount: zPositiveMoney, toAmount: zMoney.optional(), feeAmount: zMoney.optional(), notes: z.string().max(300).optional().nullable(),
  }),
}, async ({ actor, input }) => saveTransfer(actor, input));
