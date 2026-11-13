import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { chartOfAccounts } from '@/services/accounting/engine';
import { createAccount, updateAccount } from '@/services/accounting/coa.service';
import { requirePermission } from '@/services/actor';

export const GET = route({}, async ({ actor }) => { requirePermission(actor, 'ACCOUNTING', 'view'); return chartOfAccounts(); });
export const POST = route({ schema: z.discriminatedUnion('op', [
  z.object({ op: z.literal('create'), code: z.string().max(10), nameAr: z.string().trim().min(2).max(100), parentId: z.string().uuid(), subledger: z.enum(['NONE', 'CUSTOMER', 'SUPPLIER', 'ORDER', 'EMPLOYEE', 'CASH_ACCOUNT']).optional() }),
  z.object({ op: z.literal('update'), id: z.string().uuid(), nameAr: z.string().trim().min(2).max(100), isActive: z.boolean(), version: z.number().int() }),
]) }, async ({ actor, input }) => (input.op === 'create' ? createAccount(actor, input) : updateAccount(actor, input.id, input)));
