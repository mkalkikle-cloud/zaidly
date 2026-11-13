import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { entityTimeline } from '@/services/audit-query.service';
import { MODULES } from '@/domain/permissions';

export const GET = route({ schema: z.object({ module: z.enum(MODULES), entityType: z.string().max(40), entityId: z.string().max(80) }) },
  async ({ actor, input }) => entityTimeline(actor, input.module, input.entityType, input.entityId));
