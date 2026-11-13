import type { NextRequest } from 'next/server';
import { errorResponse, jsonResponse, resolveActor } from '@/lib/api';
import { saveAttachment, MAX_UPLOAD_BYTES } from '@/services/files.service';
import { Errors } from '@/lib/errors';

/** Multipart upload of a single attachment (receipt photo / PDF / logo). */
export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get('origin');
    if (!origin || new URL(origin).host !== (req.headers.get('x-forwarded-host') ?? req.headers.get('host'))) throw Errors.forbidden();
    const actor = await resolveActor();
    const len = Number(req.headers.get('content-length') ?? 0);
    if (len > MAX_UPLOAD_BYTES + 1024 * 1024) throw Errors.validation('حجم الملف أكبر من 15 ميغابايت.');
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) throw Errors.validation('لم يتم اختيار ملف.');
    const rec = await saveAttachment(actor, Buffer.from(await file.arrayBuffer()), file.name);
    return jsonResponse({ data: { id: rec.id, mime: rec.mime, sizeBytes: rec.sizeBytes, originalName: rec.originalName } });
  } catch (e) {
    return errorResponse(e);
  }
}
