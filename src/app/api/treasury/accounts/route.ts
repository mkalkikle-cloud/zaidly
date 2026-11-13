import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { createCashAccount, listCashAccounts, setCashAccountActive } from '@/services/treasury.service';
import { requirePermission } from '@/services/actor';

export const GET = route({}, async ({ actor }) => {
  requirePermission(actor, 'TREASURY', 'view');
  return listCashAccounts(true);
});
export const POST = route({
  idempotent: true,
  schema: z.object({ kind: z.enum(['BOX', 'BANK']), nameAr: z.string().trim().min(2).max(80), currency: z.enum(['USD', 'LYD']), bankName: z.string().max(80).optional().nullable(), iban: z.string().max(40).optional().nullable() }),
}, async ({ actor, input }) => createCashAccount(actor, input));
export const PATCH = route({ schema: z.object({ id: z.string().uuid(), active: z.boolean() }) }, async ({ actor, input }) => {
  await setCashAccountActive(actor, input.id, input.active);
  return { ok: true };
});
