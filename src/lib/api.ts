import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import type { ZodTypeAny, z } from 'zod';
import { AppError, Errors } from './errors';
import { getSessionToken, requestMeta } from './session';
import { validateSession } from '@/services/auth.service';
import { loadActor, type Actor } from '@/services/actor';
import { prisma } from './db';
import { sha256 } from './crypto';
import { toJson } from './json';
import { Prisma } from '@prisma/client';
import './zod-ar';

interface RouteOpts<S extends ZodTypeAny | undefined> {
  schema?: S;
  /** require Idempotency-Key header for this mutation (D-28) */
  idempotent?: boolean;
  /** allow sessions that still need 2FA / password change */
  allowPending?: boolean;
  /** public (no session) */
  public?: boolean;
}

type Params = Record<string, string>;
interface Ctx<I> {
  actor: Actor;
  input: I;
  req: NextRequest;
  params: Params;
}

export function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): NextResponse {
  return new NextResponse(toJson(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders } });
}

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof AppError) return jsonResponse({ error: { code: e.code, message: e.messageAr, details: e.details ?? null } }, e.status);
  if (e && typeof e === 'object' && 'issues' in e) {
    const issues = (e as { issues: Array<{ path: (string | number)[]; message: string }> }).issues;
    return jsonResponse({ error: { code: 'VALIDATION', message: issues[0]?.message ?? 'بيانات غير صالحة', details: issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } }, 422);
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    return jsonResponse({ error: { code: 'DUPLICATE', message: 'القيمة مسجلة مسبقاً (مكررة).' } }, 409);
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/JOURNAL_UNBALANCED/.test(msg)) return jsonResponse({ error: { code: 'UNBALANCED', message: 'القيد غير متوازن — تم رفض العملية.' } }, 422);
  if (/IMMUTABLE/.test(msg)) return jsonResponse({ error: { code: 'IMMUTABLE', message: 'هذا السجل غير قابل للتعديل.' } }, 422);
  console.error('[api] unhandled error', e);
  return jsonResponse({ error: { code: 'INTERNAL', message: 'حدث خطأ غير متوقع في الخادم. لم يتم حفظ العملية، حاول مجدداً.' } }, 500);
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** CSRF defence: mutating requests must come from our own origin. */
function assertSameOrigin(req: NextRequest) {
  if (!MUTATING.has(req.method)) return;
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origin || !host) throw new AppError('CSRF', 'طلب مرفوض (مصدر غير موثوق).', 403);
  if (new URL(origin).host !== host) throw new AppError('CSRF', 'طلب مرفوض (مصدر غير موثوق).', 403);
}

export async function resolveActor(opts: { allowPending?: boolean } = {}): Promise<Actor> {
  const token = await getSessionToken();
  const s = await validateSession(token);
  if (!s) throw Errors.unauthenticated();
  if (!opts.allowPending && (!s.twoFactorOk || s.mustChangePassword)) throw Errors.unauthenticated();
  return loadActor(s.userId, { ...(await requestMeta()), sessionId: s.sessionId });
}

export function route<S extends ZodTypeAny | undefined = undefined>(
  opts: RouteOpts<S>,
  handler: (ctx: Ctx<S extends ZodTypeAny ? z.output<S> : undefined>) => Promise<unknown>,
) {
  return async (req: NextRequest, context: { params: Promise<Params> }): Promise<NextResponse> => {
    let idemKey: string | null = null;
    try {
      assertSameOrigin(req);
      const params = (await context.params) ?? {};
      const actor = opts.public ? (null as unknown as Actor) : await resolveActor({ allowPending: opts.allowPending });
      let raw: unknown = undefined;
      if (MUTATING.has(req.method)) {
        const text = await req.text();
        raw = text ? JSON.parse(text) : {};
      } else {
        raw = Object.fromEntries(req.nextUrl.searchParams.entries());
      }
      const input = opts.schema ? (opts.schema as ZodTypeAny).parse(raw) : undefined;

      if (opts.idempotent) {
        idemKey = req.headers.get('idempotency-key');
        if (!idemKey || idemKey.length < 8 || idemKey.length > 100) throw Errors.validation('مفتاح منع التكرار مفقود.');
        const reqHash = sha256(toJson({ u: req.nextUrl.pathname, b: raw }));
        const existing = await prisma.idempotencyKey.findUnique({ where: { key: idemKey } });
        if (existing) {
          if (existing.requestHash !== reqHash || existing.userId !== (actor?.userId ?? null)) throw Errors.validation('مفتاح منع التكرار مستخدم لطلب مختلف.');
          if (existing.responseStatus === 0) throw new AppError('IN_PROGRESS', 'الطلب نفسه قيد المعالجة. انتظر لحظة.', 409);
          idemKey = null; // do not delete on replay
          return jsonResponse(existing.responseBody, existing.responseStatus, { 'idempotent-replay': 'true' });
        }
        try {
          await prisma.idempotencyKey.create({ data: { key: idemKey, userId: actor?.userId ?? null, route: req.nextUrl.pathname, requestHash: reqHash, responseStatus: 0, responseBody: {} } });
        } catch {
          idemKey = null;
          throw new AppError('IN_PROGRESS', 'الطلب نفسه قيد المعالجة. انتظر لحظة.', 409);
        }
      }

      const result = await handler({ actor, input: input as never, req, params });
      if (result instanceof Response) return result as NextResponse;
      const body = { data: result ?? null };
      if (idemKey) {
        await prisma.idempotencyKey.update({ where: { key: idemKey }, data: { responseStatus: 200, responseBody: JSON.parse(toJson(body)) } });
        idemKey = null;
      }
      return jsonResponse(body, 200);
    } catch (e) {
      if (idemKey) await prisma.idempotencyKey.delete({ where: { key: idemKey } }).catch(() => undefined);
      return errorResponse(e);
    }
  };
}
