import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { balanceSheet, cashFlow, incomeStatement, profitReport, receivablesAging } from '@/services/reports.service';
import { Errors } from '@/lib/errors';

export const GET = route({ schema: z.object({ from: zDate.optional(), to: zDate.optional(), by: z.enum(['car', 'container', 'make', 'month']).optional() }) }, async ({ actor, input, params }) => {
  switch (params.kind) {
    case 'pl': return incomeStatement(actor, input);
    case 'bs': return balanceSheet(actor, input.to);
    case 'cashflow': return cashFlow(actor, input);
    case 'aging': return receivablesAging(actor, input.to);
    case 'profit': return profitReport(actor, input.by ?? 'car', input);
    default: throw Errors.notFound('التقرير');
  }
});
