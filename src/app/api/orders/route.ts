import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { orderSchema } from '@/lib/schemas/orders';
import { createOrder } from '@/services/orders.service';
import { listOrders } from '@/services/orders-query.service';

export const GET = route({ schema: z.object({ q: z.string().max(60).optional(), tab: z.string().optional(), page: z.coerce.number().optional(), customerId: z.string().uuid().optional(), containerId: z.string().uuid().optional() }) },
  async ({ actor, input }) => listOrders(actor, input as never));
export const POST = route({ idempotent: true, schema: orderSchema }, async ({ actor, input }) => createOrder(actor, input));
