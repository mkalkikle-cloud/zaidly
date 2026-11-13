import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zReason } from '@/lib/validators';
import { fineSchema } from '@/lib/schemas/money';
import { markFinePaid, updateFine, waiveFine } from '@/services/fines.service';

export const PUT = route({ schema: fineSchema }, async ({ actor, input, params }) => updateFine(actor, params.id!, input));
export const POST = route({ schema: z.discriminatedUnion('op', [z.object({ op: z.literal('waive'), reason: zReason }), z.object({ op: z.literal('paid'), paid: z.boolean() })]) }, async ({ actor, input, params }) =>
  input.op === 'waive' ? waiveFine(actor, params.id!, input.reason) : markFinePaid(actor, params.id!, input.paid));
