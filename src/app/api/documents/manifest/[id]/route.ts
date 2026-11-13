import { route } from '@/lib/api';
import { manifestDocument } from '@/services/pdf/documents.service';
import { pdfResponse } from '@/lib/pdf-response';

export const GET = route({}, async ({ actor, params }) => {
  const r = await manifestDocument(actor, params.id!);
  return pdfResponse(r.pdf, `${r.docNo}.pdf`);
});
