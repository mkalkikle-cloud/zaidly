import type { Prisma } from '@prisma/client';
import type { Actor } from './actor';
import { prisma, type Tx } from '@/lib/db';
import { Decimal } from 'decimal.js';

export type AuditAction =
  | 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'PURGE' | 'LOGIN' | 'LOGOUT' | 'LOGIN_FAILED' | 'LOGOUT_ALL'
  | 'PERMISSION_CHANGE' | 'EXPORT' | 'PRINT' | 'BACKUP' | 'RESTORE_BACKUP' | 'DATE_CHANGE' | 'STATUS_CHANGE'
  | 'TRACKING_LINK' | 'APPROVE' | 'REJECT' | 'WAIVE' | 'CLOSE_PERIOD' | 'REOPEN_PERIOD' | 'MERGE' | 'OVERRIDE'
  | 'PASSWORD_CHANGE' | 'PASSWORD_RESET' | 'TWO_FACTOR' | 'SETUP' | 'SALE_CONFIRM' | 'SALE_CANCEL' | 'POST';

export interface AuditInput {
  action: AuditAction;
  module: string;
  entityType?: string | null;
  entityId?: string | null;
  descriptionAr: string;
  before?: unknown;
  after?: unknown;
}

/** Normalize Prisma values (Decimal, Date, BigInt) into plain JSON. */
export function toPlain(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'bigint') return v.toString();
  if (Decimal.isDecimal(v) || (typeof v === 'object' && v !== null && 'toFixed' in v && 'd' in v)) return (v as Decimal).toString();
  if (Array.isArray(v)) return v.map(toPlain);
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (k === 'passwordHash' || k === 'totpSecretEnc' || k === 'tokenHash') continue; // never log secrets
      out[k] = toPlain(x);
    }
    return out;
  }
  return v;
}

const IGNORED = new Set(['updatedAt', 'version']);
export function diffObjects(before: unknown, after: unknown): Record<string, { from: unknown; to: unknown }> | null {
  const b = (toPlain(before) ?? {}) as Record<string, unknown>;
  const a = (toPlain(after) ?? {}) as Record<string, unknown>;
  if (typeof b !== 'object' || typeof a !== 'object') return null;
  const keys = new Set([...Object.keys(b), ...Object.keys(a)]);
  const d: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of keys) {
    if (IGNORED.has(k)) continue;
    if (JSON.stringify(b[k] ?? null) !== JSON.stringify(a[k] ?? null)) d[k] = { from: b[k] ?? null, to: a[k] ?? null };
  }
  return Object.keys(d).length ? d : null;
}

export async function audit(db: Tx | typeof prisma, actor: Actor | null, input: AuditInput): Promise<void> {
  const before = input.before === undefined ? null : toPlain(input.before);
  const after = input.after === undefined ? null : toPlain(input.after);
  await db.auditLog.create({
    data: {
      userId: actor && actor.roleCode !== 'SYSTEM' ? actor.userId : null,
      username: actor?.username ?? null,
      roleCode: actor?.roleCode ?? null,
      action: input.action,
      module: input.module,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      descriptionAr: input.descriptionAr,
      before: (before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (after ?? undefined) as Prisma.InputJsonValue | undefined,
      diff: (diffObjects(before, after) ?? undefined) as Prisma.InputJsonValue | undefined,
      ip: actor?.ip ?? null,
      userAgent: actor?.userAgent ?? null,
    },
  });
}
