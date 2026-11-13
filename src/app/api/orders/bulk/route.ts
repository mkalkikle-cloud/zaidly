import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { assignToContainer } from '@/services/orders.service';

export const POST = route({ schema: z.object({ op: z.literal('assignContainer'), orderIds: z.array(z.string().uuid()).min(1).max(500), containerId: z.string().uuid().nullable() }) },
  async ({ actor, input }) => assignToContainer(actor, input.orderIds, input.containerId));
