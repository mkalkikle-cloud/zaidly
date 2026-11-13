import { route } from '@/lib/api';
import { supplierPaymentSchema } from '@/lib/schemas/money';
import { saveSupplierPayment } from '@/services/suppliers.service';

export const POST = route({ idempotent: true, schema: supplierPaymentSchema }, async ({ actor, input }) => saveSupplierPayment(actor, input));
