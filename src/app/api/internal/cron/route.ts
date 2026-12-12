import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { runAlerts, housekeeping } from '@/worker/jobs';

/**
 * Scheduled jobs for hosts without the worker container (Vercel Cron, D-47).
 * Vercel calls this with "Authorization: Bearer $CRON_SECRET"; without CRON_SECRET the route stays closed.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get('authorization') ?? '');
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 });
  const alerts = await runAlerts();
  await housekeeping();
  return NextResponse.json({ ok: true, alerts });
}
