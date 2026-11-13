import { route } from '@/lib/api';
import { containerSchema } from '@/lib/schemas/orders';
import { getContainer, updateContainer } from '@/services/containers.service';

export const GET = route({}, async ({ actor, params }) => getContainer(actor, params.id!));
export const PUT = route({ schema: containerSchema }, async ({ actor, input, params }) => updateContainer(actor, params.id!, input));
