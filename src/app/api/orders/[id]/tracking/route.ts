import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { setTracking, shareTracking, trackingViews } from '@/services/tracking.service';

export const GET = route({ schema: z.object({ op: z.enum(['views', 'share']).optional() }) }, async ({ actor, input, params }) =>
  input.op === 'share' ? shareTracking(actor, params.id!) : trackingViews(actor, params.id!));
export const POST = route({ schema: z.object({ enabled: z.boolean().optional(), hidePrice: z.boolean().optional(), hideBalance: z.boolean().optional(), regenerate: z.boolean().optional() }) },
  async ({ actor, input, params }) => setTracking(actor, params.id!, input));
