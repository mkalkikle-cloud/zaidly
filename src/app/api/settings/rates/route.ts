import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zRate } from '@/lib/validators';
import { listRates, rateForDate, setRate } from '@/services/settings.service';
import { todayTripoli } from '@/domain/dates';

export const GET = route({ schema: z.object({ date: zDate.optional() }) }, async ({ input }) => ({ rate: await rateForDate(input.date ?? todayTripoli()), history: await listRates() }));
export const POST = route({ idempotent: true, schema: z.object({ effectiveDate: zDate, rate: zRate, note: z.string().max(200).optional().nullable() }) }, async ({ actor, input }) => setRate(actor, input));
