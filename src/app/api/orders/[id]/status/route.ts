import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { changeStatus } from '@/services/status.service';

export const POST = route({
  idempotent: true,
  schema: z.object({ statusId: z.string().uuid(), businessAt: z.string().datetime({ offset: true }), locationText: z.string().max(200).optional().nullable(), note: z.string().max(500).optional().nullable(), visibleToCustomer: z.boolean().optional(), confirmBackward: z.boolean().optional(), overrideReason: z.string().max(500).optional().nullable() }),
}, async ({ actor, input, params }) => changeStatus(actor, params.id!, input));
