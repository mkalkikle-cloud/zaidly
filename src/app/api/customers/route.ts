import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { customerSchema } from '@/lib/schemas/money';
import { createCustomer, listCustomers } from '@/services/customers.service';

export const GET = route({ schema: z.object({ q: z.string().max(60).optional(), page: z.coerce.number().optional() }) }, async ({ actor, input }) => listCustomers(actor, input));
export const POST = route({ idempotent: true, schema: customerSchema }, async ({ actor, input }) => createCustomer(actor, input));
