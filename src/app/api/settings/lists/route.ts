import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { allLists, upsertItem } from '@/services/settings.service';
import { LIST_TYPES } from '@/domain/seed-data';

export const GET = route({}, async () => allLists());
export const POST = route({
  schema: z.object({
    id: z.string().uuid().optional(), listType: z.enum(Object.values(LIST_TYPES) as [string, ...string[]]), labelAr: z.string().trim().min(1).max(120),
    code: z.string().max(40).optional().nullable(), parentId: z.string().uuid().optional().nullable(), sortOrder: z.number().int().optional(),
    isActive: z.boolean().optional(), glAccountId: z.string().uuid().optional().nullable(), version: z.number().int().optional(),
  }),
}, async ({ actor, input }) => upsertItem(actor, input as Parameters<typeof upsertItem>[1]));
