import { route } from '@/lib/api';
import { paymentSchema } from '@/lib/schemas/money';
import { updatePayment } from '@/services/payments.service';

export const PUT = route({ schema: paymentSchema }, async ({ actor, input, params }) => updatePayment(actor, params.id!, input));
