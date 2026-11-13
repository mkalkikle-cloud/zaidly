import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zPositiveMoney, zReason } from '@/lib/validators';
import { listDiscounts, requestDiscount } from '@/services/discounts.service';

export const GET = route({ schema: z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional() }) }, async ({ actor, input }) => listDiscounts(actor, input));
export const POST = route({ idempotent: true, schema: z.object({ orderId: z.string().uuid(), kind: z.enum(['FIXED', 'PERCENT']), value: zPositiveMoney, reason: zReason, businessDate: zDate.optional() }) },
  async ({ actor, input }) => requestDiscount(actor, input));
