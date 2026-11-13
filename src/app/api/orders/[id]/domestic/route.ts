import { route } from '@/lib/api';
import { domesticSchema } from '@/lib/schemas/money';
import { saveDomesticShipment } from '@/services/suppliers.service';

export const POST = route({ idempotent: true, schema: domesticSchema }, async ({ actor, input, params }) => saveDomesticShipment(actor, { ...input, orderId: params.id! }));
