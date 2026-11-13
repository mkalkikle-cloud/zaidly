import { route } from '@/lib/api';
import { supplierSchema } from '@/lib/schemas/money';
import { listSuppliers, upsertSupplier } from '@/services/suppliers.service';

export const GET = route({}, async ({ actor }) => listSuppliers(actor));
export const POST = route({ idempotent: true, schema: supplierSchema }, async ({ actor, input }) => upsertSupplier(actor, input));
