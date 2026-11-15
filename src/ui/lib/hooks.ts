'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, newIdempotencyKey } from './api-client';
import { toast } from 'sonner';

export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

/** Form state persisted to localStorage so a dropped connection / reload never loses input. */
export function useDraft<T extends object>(key: string | null, initial: T): [T, (patch: Partial<T> | ((s: T) => T)) => void, () => void] {
  const [state, setState] = useState<T>(initial);
  const loaded = useRef(false);
  useEffect(() => {
    if (!key || loaded.current) return;
    loaded.current = true;
    try {
      const raw = localStorage.getItem(`draft:${key}`);
      if (raw) setState({ ...initial, ...(JSON.parse(raw) as Partial<T>) });
    } catch {
      /* storage unavailable */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!key || !loaded.current) return;
    try {
      localStorage.setItem(`draft:${key}`, JSON.stringify(state));
    } catch {
      /* storage unavailable */
    }
  }, [key, state]);
  const update = useCallback((patch: Partial<T> | ((s: T) => T)) => {
    setState((s) => (typeof patch === 'function' ? patch(s) : { ...s, ...patch }));
  }, []);
  const clear = useCallback(() => {
    if (key) {
      try {
        localStorage.removeItem(`draft:${key}`);
      } catch {
        /* ignore */
      }
    }
    setState(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [state, update, clear];
}

/**
 * Submit helper: one idempotency key per logical submission (kept across retries, renewed after success),
 * blocks double clicks, shows Arabic toasts, surfaces field errors.
 */
/** Fired on window when the server rejects a save because the record changed meanwhile. */
export const CONFLICT_EVENT = 'fc:version-conflict';

export function useSubmit<TRes = unknown>() {
  const keyRef = useRef<string>(newIdempotencyKey());
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState(false);
  const submit = useCallback(
    async (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body: unknown, opts: { success?: string; silent?: boolean } = {}): Promise<TRes | null> => {
      if (pending) return null;
      setPending(true);
      setFieldErrors({});
      setConflict(false);
      try {
        const r = await api<TRes>(method, url, body, { idempotencyKey: keyRef.current });
        keyRef.current = newIdempotencyKey();
        if (opts.success) toast.success(opts.success);
        return r;
      } catch (e) {
        if (e instanceof ApiError) {
          if (e.code === 'VERSION_CONFLICT') {
            setConflict(true);
            // the app shell shows the blocking conflict dialog (no silent overwrite, reload to see the latest data)
            if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CONFLICT_EVENT));
          }
          if (e.code === 'OFFLINE') {
            toast.error(e.message, { duration: 8000 });
          } else {
            // a server-side rejection is final for this payload → new key for the corrected retry
            keyRef.current = newIdempotencyKey();
            if (Array.isArray(e.details)) {
              const fe: Record<string, string> = {};
              for (const d of e.details as Array<{ path: string; message: string }>) if (d.path && !fe[d.path]) fe[d.path] = d.message;
              setFieldErrors(fe);
            }
            if (!opts.silent) toast.error(e.message, { duration: 7000 });
          }
        } else {
          toast.error('حدث خطأ غير متوقع.');
        }
        return null;
      } finally {
        setPending(false);
      }
    },
    [pending],
  );
  return { submit, pending, fieldErrors, conflict, setConflict };
}
