import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { bulkChangeStatus } from '@/services/status.service';

export const POST = route({
  idempotent: true,
  schema: z.object({ orderIds: z.array(z.string().uuid()).min(1).max(500), statusId: z.string().uuid(), businessAt: z.string().datetime({ offset: true }), locationText: z.string().max(200).optional().nullable(), note: z.string().max(500).optional().nullable(), visibleToCustomer: z.boolean().optional() }),
}, async ({ actor, input }) => bulkChangeStatus(actor, input.orderIds, input));
