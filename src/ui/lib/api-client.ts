'use client';
/**
 * Resilient client for our JSON API:
 * - idempotency key per logical submission (reused across retries → no duplicates)
 * - automatic retry with backoff on network failure / 502-504
 * - Arabic error messages from the server; clear "no connection" message
 */
export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number, public details?: unknown) {
    super(message);
  }
}

export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const OFFLINE_MESSAGE = 'لا يوجد اتصال بالإنترنت أو الخادم لا يستجيب. بياناتك محفوظة في النموذج — أعد المحاولة عند عودة الاتصال.';

export async function api<T = unknown>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  body?: unknown,
  opts: { idempotencyKey?: string; retries?: number } = {},
): Promise<T> {
  const retries = opts.retries ?? (method === 'GET' || opts.idempotencyKey ? 3 : 0);
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(opts.idempotencyKey ? { 'idempotency-key': opts.idempotencyKey } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if ([502, 503, 504].includes(res.status) && attempt < retries) {
        await sleep(600 * 2 ** attempt);
        continue;
      }
      if (res.status === 409) {
        const j = await res.json().catch(() => null);
        if (j?.error?.code === 'IN_PROGRESS' && attempt < retries) {
          await sleep(800 * 2 ** attempt);
          continue;
        }
        throw new ApiError(j?.error?.code ?? 'CONFLICT', j?.error?.message ?? 'تعارض في البيانات.', 409, j?.error?.details);
      }
      const text = await res.text();
      const json = text ? JSON.parse(text) : {};
      if (!res.ok) {
        if (res.status === 401 && typeof window !== 'undefined' && !url.includes('/api/auth/')) {
          window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
        }
        throw new ApiError(json?.error?.code ?? 'ERROR', json?.error?.message ?? 'حدث خطأ.', res.status, json?.error?.details);
      }
      return json.data as T;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      lastErr = e;
      if (attempt < retries) {
        await sleep(600 * 2 ** attempt);
        continue;
      }
    }
  }
  throw new ApiError('OFFLINE', OFFLINE_MESSAGE, 0, lastErr instanceof Error ? lastErr.message : undefined);
}
