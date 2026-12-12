import type { NextRequest } from 'next/server';
import { errorResponse } from '@/lib/api';
import { Errors } from '@/lib/errors';
import { rateLimit } from '@/services/tracking.service';
import { listingPhoto } from '@/services/website.service';
import { storage } from '@/services/storage';

/** Public photo of a car listed in the website market (customer-visible photos only). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; photoId: string }> }) {
  try {
    const { id, photoId } = await ctx.params;
    if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(photoId)) throw Errors.notFound('الصورة');
    await rateLimit(`listing-photo:${req.headers.get('x-forwarded-for') ?? 'x'}`, 600, 60);
    const p = await listingPhoto(id, photoId);
    const data = await storage().get(req.nextUrl.searchParams.get('size') === 'thumb' ? p.thumbKey : p.fileKey);
    return new Response(new Uint8Array(data), { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=3600' } });
  } catch (e) {
    return errorResponse(e);
  }
}
