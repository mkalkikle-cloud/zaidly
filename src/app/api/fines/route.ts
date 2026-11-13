import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { fineSchema } from '@/lib/schemas/money';
import { createFine, listFines } from '@/services/fines.service';

export const GET = route({ schema: z.object({ status: z.enum(['PENDING', 'PAID', 'WAIVED']).optional(), chargedTo: z.enum(['COMPANY', 'CUSTOMER']).optional() }) }, async ({ actor, input }) => listFines(actor, input));
export const POST = route({ idempotent: true, schema: fineSchema }, async ({ actor, input }) => createFine(actor, input));
