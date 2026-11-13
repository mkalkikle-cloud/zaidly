import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zRate } from '@/lib/validators';
import { postOpeningBalances } from '@/services/accounting/accounting.service';

const signed = z.string().regex(/^-?\d+(\.\d{1,2})?$/, { message: 'مبلغ غير صالح' });
export const POST = route({ idempotent: true, schema: z.object({
  businessDate: zDate,
  cash: z.array(z.object({ cashAccountId: z.string().uuid(), amount: signed, rate: zRate })),
  customers: z.array(z.object({ customerId: z.string().uuid(), amountUsd: signed })),
  suppliers: z.array(z.object({ supplierId: z.string().uuid(), amountUsd: signed })),
  capitalUsd: signed.optional(),
}) }, async ({ actor, input }) => postOpeningBalances(actor, input));
