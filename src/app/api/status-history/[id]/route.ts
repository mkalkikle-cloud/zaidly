import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { updateHistoryEntry } from '@/services/status.service';

export const PUT = route({
  schema: z.object({ businessAt: z.string().datetime({ offset: true }), locationText: z.string().max(200).nullable(), note: z.string().max(500).nullable(), visibleToCustomer: z.boolean(), version: z.number().int(), reason: z.string().max(500).optional().nullable() }),
}, async ({ actor, input, params }) => updateHistoryEntry(actor, params.id!, input));
