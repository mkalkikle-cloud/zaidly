import type { NextRequest } from 'next/server';
import { errorResponse, resolveActor, route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { readPhoto, updatePhoto, STAGES } from '@/services/photos.service';
import { requirePermission } from '@/services/actor';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveActor();
    const { id } = await ctx.params;
    const { photo, data } = await readPhoto(id, req.nextUrl.searchParams.get('size') === 'thumb' ? 'thumb' : 'full');
    requirePermission(actor, photo.ownerType === 'ORDER' ? 'ORDERS' : 'CONTAINERS', 'view');
    return new Response(new Uint8Array(data), { headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=604800, immutable' } });
  } catch (e) {
    return errorResponse(e);
  }
}

export const PATCH = route({
  schema: z.object({ stage: z.enum(STAGES as [string, ...string[]]).optional(), visibleToCustomer: z.boolean().optional(), isMain: z.boolean().optional(), showOnContainerCars: z.boolean().optional(), caption: z.string().max(200).optional().nullable() }),
}, async ({ actor, input, params }) => updatePhoto(actor, params.id!, input as Parameters<typeof updatePhoto>[2]));
