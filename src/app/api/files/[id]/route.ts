import type { NextRequest } from 'next/server';
import { errorResponse, resolveActor } from '@/lib/api';
import { readFileRecord } from '@/services/files.service';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveActor();
    const { id } = await ctx.params;
    const { meta, data } = await readFileRecord(actor, id);
    return new Response(new Uint8Array(data), {
      headers: { 'content-type': meta.mime, 'cache-control': 'private, max-age=86400', 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(meta.originalName ?? meta.id)}`, 'x-content-type-options': 'nosniff' },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
