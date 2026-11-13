import { route } from '@/lib/api';
import { costSchema } from '@/lib/schemas/orders';
import { updateCost } from '@/services/orders.service';
import { Errors } from '@/lib/errors';

export const PUT = route({ schema: costSchema }, async ({ actor, input, params }) => {
  if (input.version === undefined) throw Errors.validation('رقم الإصدار مفقود.');
  return updateCost(actor, params.costId!, { ...input, version: input.version, exchangeRate: input.exchangeRate ?? null, supplierId: input.supplierId ?? null, cashAccountId: input.cashAccountId ?? null, description: input.description ?? null });
});
