import type { NextRequest } from 'next/server';

/** The public website may be indexed; the staff app, tracking pages and customer portal never (T31). */
export function GET(req: NextRequest) {
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(':')[0];
  const site = process.env.SITE_DOMAIN;
  const closed = host === process.env.TRACK_DOMAIN || (!!site && host !== site);
  const body = closed
    ? 'User-agent: *\nDisallow: /\n'
    : 'User-agent: *\nAllow: /$\nAllow: /calculator\nAllow: /market\nAllow: /find-car\nAllow: /brand/\nDisallow: /\n';
  return new Response(body, { headers: { 'content-type': 'text/plain' } });
}
