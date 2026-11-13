import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { statementDocument } from '@/services/pdf/documents.service';
import { pdfResponse } from '@/lib/pdf-response';

export const GET = route({ schema: z.object({ from: zDate.optional(), to: zDate.optional() }) }, async ({ actor, input, params }) => {
  const r = await statementDocument(actor, params.id!, input.from, input.to);
  return pdfResponse(r.pdf, 'statement.pdf');
});
