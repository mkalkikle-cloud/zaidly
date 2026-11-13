import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zPositiveMoney, zRate, zReason } from '@/lib/validators';
import { customerSchema } from '@/lib/schemas/money';
import { createAdjustment, creditNote, getCustomer, mergeCustomers, setBlocked, updateCustomer, customerStatement } from '@/services/customers.service';

export const GET = route({ schema: z.object({ statement: z.string().optional(), from: zDate.optional(), to: zDate.optional() }) }, async ({ actor, input, params }) =>
  input.statement ? customerStatement(actor, params.id!, input.from, input.to) : getCustomer(actor, params.id!));
export const PUT = route({ schema: customerSchema }, async ({ actor, input, params }) => updateCustomer(actor, params.id!, input));
const ops = z.discriminatedUnion('op', [
  z.object({ op: z.literal('block'), blocked: z.boolean(), reason: z.string().max(300).nullable() }),
  z.object({ op: z.literal('adjust'), kind: z.enum(['DEBIT', 'CREDIT']), businessDate: zDate, amount: zPositiveMoney, currency: z.enum(['USD', 'LYD']), exchangeRate: zRate.optional().nullable(), reason: zReason }),
  z.object({ op: z.literal('creditNote'), orderId: z.string().uuid(), amount: zPositiveMoney, businessDate: zDate, reason: zReason }),
  z.object({ op: z.literal('mergeInto'), targetId: z.string().uuid() }),
]);
export const POST = route({ idempotent: true, schema: ops }, async ({ actor, input, params }) => {
  const id = params.id!;
  switch (input.op) {
    case 'block': await setBlocked(actor, id, input.blocked, input.reason); return { ok: true };
    case 'adjust': return createAdjustment(actor, { customerId: id, ...input });
    case 'creditNote': return creditNote(actor, input);
    case 'mergeInto': return mergeCustomers(actor, id, input.targetId);
  }
});
