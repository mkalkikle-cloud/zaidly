import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zOptText, zVersion } from '@/lib/validators';
import { updateWebRequest } from '@/services/website.service';

const schema = z.object({ status: z.enum(['NEW', 'CONTACTED', 'CLOSED']), staffNote: zOptText(1000), version: zVersion });
export const PUT = route({ schema }, async ({ actor, input, params }) => updateWebRequest(actor, params.id!, input));
