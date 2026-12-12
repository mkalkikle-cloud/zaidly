import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { requestMeta } from '@/lib/session';
import { createWebRequest } from '@/services/website.service';

const schema = z.object({
  kind: z.enum(['CALCULATOR', 'FIND_CAR', 'LISTING', 'CONTACT']),
  name: z.string().trim().min(2, { message: 'اكتب اسمك' }).max(80),
  phone: z.string().trim().min(7, { message: 'اكتب رقم هاتفك' }).max(20),
  message: z.string().trim().max(1000).optional().nullable(),
  orderId: z.string().uuid().optional().nullable(),
  payload: z.record(z.unknown()).default({}),
  website: z.string().max(200).optional().nullable(), // honeypot (hidden field)
});

/** Public: a visitor sends a request from the website (no login). */
export const POST = route({ public: true, schema }, async ({ input }) => {
  const { ip } = await requestMeta();
  return createWebRequest({ ...input, honeypot: input.website }, ip);
});
