import type { NextRequest } from 'next/server';
import { errorResponse, jsonResponse, resolveActor } from '@/lib/api';
import { listPhotos, uploadPhoto, STAGES } from '@/services/photos.service';
import { Errors } from '@/lib/errors';
import type { PhotoOwner, PhotoStage } from '@prisma/client';

export async function GET(req: NextRequest) {
  try {
    const actor = await resolveActor();
    const ownerType = req.nextUrl.searchParams.get('ownerType') as PhotoOwner;
    const ownerId = req.nextUrl.searchParams.get('ownerId') ?? '';
    if (!['ORDER', 'CONTAINER'].includes(ownerType) || !/^[0-9a-f-]{36}$/.test(ownerId)) throw Errors.validation('طلب غير صالح.');
    return jsonResponse({ data: await listPhotos(actor, ownerType, ownerId) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Multi-upload (multipart): fields ownerType, ownerId, stage, visibleToCustomer, files[] */
export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get('origin');
    if (!origin || new URL(origin).host !== (req.headers.get('x-forwarded-host') ?? req.headers.get('host'))) throw Errors.forbidden();
    const actor = await resolveActor();
    const form = await req.formData();
    const ownerType = String(form.get('ownerType')) as PhotoOwner;
    const ownerId = String(form.get('ownerId'));
    const stage = String(form.get('stage')) as PhotoStage;
    if (!['ORDER', 'CONTAINER'].includes(ownerType) || !STAGES.includes(stage)) throw Errors.validation('بيانات غير صالحة.');
    const files = form.getAll('files').filter((f): f is File => f instanceof File);
    if (!files.length) throw Errors.validation('اختر صورة واحدة على الأقل.');
    if (files.length > 30) throw Errors.validation('الحد الأقصى 30 صورة في المرة الواحدة.');
    const out = [];
    for (const f of files) out.push(await uploadPhoto(actor, { ownerType, ownerId, stage, buffer: Buffer.from(await f.arrayBuffer()), visibleToCustomer: form.get('visibleToCustomer') === 'true' }));
    return jsonResponse({ data: out });
  } catch (e) {
    return errorResponse(e);
  }
}
