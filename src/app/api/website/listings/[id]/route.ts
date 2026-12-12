import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zOptMoney, zOptText, zVersion } from '@/lib/validators';
import { setListing } from '@/services/website.service';

const schema = z.object({
  listed: z.boolean(),
  priceUsd: zOptMoney.transform((v) => v ?? null),
  note: zOptText(500),
  verdict: z.enum(['GOOD', 'CAUTION', 'BAD']).nullable(),
  expertNote: zOptText(500),
  version: zVersion,
});
/** Offer an order in the website market (or withdraw it). */
export const PUT = route({ schema }, async ({ actor, input, params }) => setListing(actor, params.id!, input));
