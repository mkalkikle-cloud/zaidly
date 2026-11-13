import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zReason } from '@/lib/validators';
import { cancelSale, changeSaleDate, confirmSale, resnapshotCustomsRate, revertCustomsToEstimate } from '@/services/orders.service';

const schema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('confirm'), businessDate: zDate, version: z.number().int() }),
  z.object({ op: z.literal('cancel'), reason: zReason }),
  z.object({ op: z.literal('changeDate'), businessDate: zDate, reason: zReason }),
  z.object({ op: z.literal('customsEstimate'), reason: zReason }),
  z.object({ op: z.literal('customsResnapshot') }),
]);

export const POST = route({ schema }, async ({ actor, input, params }) => {
  const id = params.id!;
  switch (input.op) {
    case 'confirm': return confirmSale(actor, id, input);
    case 'cancel': return cancelSale(actor, id, input.reason);
    case 'changeDate': return changeSaleDate(actor, id, input.businessDate, input.reason);
    case 'customsEstimate': return revertCustomsToEstimate(actor, id, input.reason);
    case 'customsResnapshot': return resnapshotCustomsRate(actor, id);
  }
});
