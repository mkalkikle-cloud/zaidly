import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zPositiveMoney } from '@/lib/validators';
import { allocatePayment } from '@/services/payments.service';

export const POST = route({ idempotent: true, schema: z.object({ paymentId: z.string().uuid(), orderId: z.string().uuid(), amount: zPositiveMoney, businessDate: zDate }) }, async ({ actor, input }) => {
  await allocatePayment(actor, input);
  return { ok: true };
});
