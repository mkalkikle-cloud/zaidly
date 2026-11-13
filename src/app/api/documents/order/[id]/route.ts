import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { orderDocument } from '@/services/pdf/documents.service';
import { pdfResponse } from '@/lib/pdf-response';

export const GET = route({ schema: z.object({ kind: z.enum(['INVOICE', 'PROFORMA', 'DELIVERY_NOTE']) }) }, async ({ actor, input, params }) => {
  const r = await orderDocument(actor, params.id!, input.kind);
  return pdfResponse(r.pdf, `${r.docNo}.pdf`);
});
