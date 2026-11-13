import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { paymentSchema } from '@/lib/schemas/money';
import { createPayment, listPayments } from '@/services/payments.service';

export const GET = route({ schema: z.object({ q: z.string().max(60).optional(), customerId: z.string().uuid().optional(), orderId: z.string().uuid().optional(), from: zDate.optional(), to: zDate.optional(), page: z.coerce.number().optional() }) },
  async ({ actor, input }) => listPayments(actor, input));
export const POST = route({ idempotent: true, schema: paymentSchema }, async ({ actor, input }) => createPayment(actor, input));
