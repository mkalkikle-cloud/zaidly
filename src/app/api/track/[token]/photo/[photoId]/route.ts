import type { NextRequest } from 'next/server';
import { errorResponse } from '@/lib/api';
import { publicPhoto, rateLimit } from '@/services/tracking.service';
import { storage } from '@/services/storage';

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string; photoId: string }> }) {
  try {
    const { token, photoId } = await ctx.params;
    await rateLimit(`track-photo:${req.headers.get('x-forwarded-for') ?? 'x'}`, 300, 60);
    const p = await publicPhoto(token, photoId);
    const data = await storage().get(req.nextUrl.searchParams.get('size') === 'thumb' ? p.thumbKey : p.fileKey);
    return new Response(new Uint8Array(data), { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=86400', 'x-robots-tag': 'noindex' } });
  } catch (e) {
    return errorResponse(e);
  }
}
