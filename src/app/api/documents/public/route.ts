import type { NextRequest } from 'next/server';
import { errorResponse } from '@/lib/api';
import { Errors } from '@/lib/errors';
import { SYSTEM_ACTOR } from '@/services/actor';
import { orderDocument, receiptDocument, verifyDocLink } from '@/services/pdf/documents.service';
import { pdfResponse } from '@/lib/pdf-response';

/** Signed, expiring customer link to a PDF (shared via WhatsApp). */
export async function GET(req: NextRequest) {
  try {
    const v = verifyDocLink(req.nextUrl.searchParams.get('d') ?? '');
    if (!v) throw Errors.notFound('المستند');
    const actor = { ...SYSTEM_ACTOR, username: 'customer-link', ip: req.headers.get('x-forwarded-for'), userAgent: req.headers.get('user-agent') };
    const r = v.kind === 'RECEIPT' ? await receiptDocument(actor, v.id) : await orderDocument(actor, v.id, v.kind as 'INVOICE' | 'PROFORMA' | 'DELIVERY_NOTE');
    return pdfResponse(r.pdf, `${r.docNo}.pdf`);
  } catch (e) {
    return errorResponse(e);
  }
}
