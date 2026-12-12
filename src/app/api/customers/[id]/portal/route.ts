import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { disablePortalAccess, getPortalAccess, setPortalAccess } from '@/services/portal.service';

export const GET = route({}, async ({ actor, params }) => getPortalAccess(actor, params.id!));
const ops = z.discriminatedUnion('op', [
  z.object({ op: z.literal('set'), phone: z.string().trim().min(7).max(20), password: z.string().max(128).optional().nullable() }),
  z.object({ op: z.literal('disable') }),
]);
/** Create / reset / disable the customer's website login. */
export const POST = route({ schema: ops }, async ({ actor, input, params }) => {
  if (input.op === 'disable') {
    await disablePortalAccess(actor, params.id!);
    return { ok: true };
  }
  return setPortalAccess(actor, params.id!, { phone: input.phone, password: input.password });
});
