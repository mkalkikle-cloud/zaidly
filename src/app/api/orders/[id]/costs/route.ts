import { route } from '@/lib/api';
import { costSchema } from '@/lib/schemas/orders';
import { addCost } from '@/services/orders.service';

export const POST = route({ idempotent: true, schema: costSchema }, async ({ actor, input, params }) =>
  addCost(actor, params.id!, { ...input, exchangeRate: input.exchangeRate ?? null, supplierId: input.supplierId ?? null, cashAccountId: input.cashAccountId ?? null, description: input.description ?? null }));
