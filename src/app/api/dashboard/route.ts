import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { dashboard, dashboardCharts } from '@/services/reports.service';

export const GET = route({ schema: z.object({ from: zDate.optional(), to: zDate.optional(), charts: z.string().optional() }) }, async ({ actor, input }) =>
  input.charts ? dashboardCharts(actor) : dashboard(actor, input));
