import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { listStatuses, upsertStatus } from '@/services/settings.service';

export const GET = route({}, async () => listStatuses(true));
export const POST = route({
  schema: z.object({
    id: z.string().uuid().optional(), nameAr: z.string().trim().min(1).max(80),
    category: z.enum(['PRE_SHIPPING', 'LOADED', 'IN_TRANSIT', 'ARRIVED', 'DOMESTIC', 'READY', 'DELIVERED', 'CANCELLED']),
    sortOrder: z.number().int(), isActive: z.boolean().optional(), version: z.number().int().optional(),
  }),
}, async ({ actor, input }) => upsertStatus(actor, input));
