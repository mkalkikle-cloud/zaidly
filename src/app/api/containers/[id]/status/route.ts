import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { changeContainerStatus, previewCascade } from '@/services/status.service';
import { requirePermission } from '@/services/actor';

export const GET = route({ schema: z.object({ statusId: z.string().uuid() }) }, async ({ actor, input, params }) => {
  requirePermission(actor, 'CONTAINERS', 'view');
  return previewCascade(params.id!, input.statusId);
});
export const POST = route({
  idempotent: true,
  schema: z.object({ statusId: z.string().uuid(), version: z.number().int(), cascade: z.boolean(), businessAt: z.string().datetime({ offset: true }), locationText: z.string().max(200).optional().nullable(), note: z.string().max(500).optional().nullable(), visibleToCustomer: z.boolean().optional() }),
}, async ({ actor, input, params }) => changeContainerStatus(actor, params.id!, input));
