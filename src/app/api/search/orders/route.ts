import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { listOrders } from '@/services/orders-query.service';

export const GET = route({ schema: z.object({ q: z.string().max(60).optional(), customerId: z.string().uuid().optional() }) }, async ({ actor, input }) => {
  const r = await listOrders(actor, { q: input.q, customerId: input.customerId, pageSize: 20 });
  return r.rows.map((o) => ({ id: o.id, label: `${o.orderNo} — ${o.modelText ?? ''} ${o.modelYear}`, sub: `VIN …${o.vin.slice(-6)}` }));
});
