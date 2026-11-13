import { route } from '@/lib/api';
import { receiptDocument } from '@/services/pdf/documents.service';
import { pdfResponse } from '@/lib/pdf-response';

export const GET = route({}, async ({ actor, params }) => {
  const r = await receiptDocument(actor, params.id!);
  return pdfResponse(r.pdf, `${r.docNo}.pdf`);
});
