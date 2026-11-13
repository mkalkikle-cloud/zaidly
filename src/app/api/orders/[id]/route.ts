import { route } from '@/lib/api';
import { orderSchema } from '@/lib/schemas/orders';
import { getOrder, updateOrder } from '@/services/orders.service';

export const GET = route({}, async ({ actor, params }) => getOrder(actor, params.id!));
export const PUT = route({ schema: orderSchema }, async ({ actor, input, params }) => updateOrder(actor, params.id!, input));
