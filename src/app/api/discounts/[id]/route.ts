import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { decideDiscount } from '@/services/discounts.service';

export const POST = route({ schema: z.object({ approve: z.boolean(), note: z.string().max(300).optional().nullable() }) }, async ({ actor, input, params }) => decideDiscount(actor, params.id!, input.approve, input.note ?? null));
