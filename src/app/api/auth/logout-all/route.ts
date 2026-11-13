import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zId } from '@/lib/validators';
import { logoutEverywhere } from '@/services/auth.service';

export const POST = route({ schema: z.object({ userId: zId }) }, async ({ actor, input }) => ({ revoked: await logoutEverywhere(actor, input.userId) }));
