import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { containerSchema } from '@/lib/schemas/orders';
import { createContainer, listContainers } from '@/services/containers.service';

export const GET = route({ schema: z.object({ q: z.string().max(40).optional(), statusId: z.string().uuid().optional(), page: z.coerce.number().optional(), sort: z.string().optional(), dir: z.enum(['asc', 'desc']).optional() }) },
  async ({ actor, input }) => listContainers(actor, input));
export const POST = route({ idempotent: true, schema: containerSchema }, async ({ actor, input }) => createContainer(actor, input));
