import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { supplierSchema } from '@/lib/schemas/money';
import { supplierStatement, upsertSupplier } from '@/services/suppliers.service';

export const GET = route({ schema: z.object({ from: zDate.optional(), to: zDate.optional() }) }, async ({ actor, input, params }) => supplierStatement(actor, params.id!, input.from, input.to));
export const PUT = route({ schema: supplierSchema }, async ({ actor, input, params }) => upsertSupplier(actor, { ...input, id: params.id! }));
