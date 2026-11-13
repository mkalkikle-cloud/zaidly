import type { Action, AdminCapability, FieldKey, Module } from '@/domain/permissions';
import { ADMIN_CAPABILITIES, ACTIONS, FIELD_KEYS, MODULES } from '@/domain/permissions';
import { Errors } from '@/lib/errors';
import { prisma, type Tx } from '@/lib/db';
import { dec } from '@/domain/money';

/** The authenticated caller, resolved on the server for every request. */
export interface Actor {
  userId: string;
  username: string;
  fullName: string;
  roleId: string;
  roleCode: string;
  roleNameAr: string;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  permissions: ReadonlySet<string>; // "MODULE:action"
  fields: ReadonlySet<FieldKey>;
  capabilities: ReadonlySet<AdminCapability>;
  discountLimitUsd: string;
  dateWindowBack: number;
  dateWindowForward: number;
  ip: string | null;
  userAgent: string | null;
  sessionId: string | null;
}

function MODULES_ALL(): string[] {
  return MODULES.flatMap((m) => ACTIONS.map((a) => `${m}:${a}`));
}
function FIELDS_ALL(): FieldKey[] {
  return [...FIELD_KEYS];
}

/** Internal actor for scheduled jobs (backups, alerts). Never exposed over HTTP. */
export const SYSTEM_ACTOR: Actor = {
  userId: '00000000-0000-0000-0000-000000000000', username: 'system', fullName: 'النظام', roleId: '', roleCode: 'SYSTEM',
  roleNameAr: 'النظام', isSuperAdmin: false, isAdmin: true, permissions: new Set(MODULES_ALL()), fields: new Set(FIELDS_ALL()),
  capabilities: new Set(ADMIN_CAPABILITIES), discountLimitUsd: '0', dateWindowBack: 0, dateWindowForward: 0,
  ip: null, userAgent: null, sessionId: null,
};

export async function loadActor(
  userId: string,
  meta: { ip?: string | null; userAgent?: string | null; sessionId?: string | null } = {},
  db: Tx | typeof prisma = prisma,
): Promise<Actor> {
  const u = await db.user.findUnique({
    where: { id: userId },
    include: { role: { include: { permissions: true, fieldPermissions: true } }, adminGrants: true },
  });
  if (!u || !u.isActive) throw Errors.unauthenticated();
  const isAdmin = u.isSuperAdmin || u.role.isAdmin;
  const caps = new Set<AdminCapability>(isAdmin ? ADMIN_CAPABILITIES : (u.adminGrants.map((g) => g.capability) as AdminCapability[]));
  return {
    userId: u.id, username: u.username, fullName: u.fullName, roleId: u.roleId, roleCode: u.role.code, roleNameAr: u.role.nameAr,
    isSuperAdmin: u.isSuperAdmin, isAdmin,
    permissions: new Set(isAdmin ? allPerms() : u.role.permissions.map((p) => `${p.module}:${p.action}`)),
    fields: new Set((isAdmin ? ALL_FIELDS : u.role.fieldPermissions.map((f) => f.fieldKey)) as FieldKey[]),
    capabilities: caps,
    discountLimitUsd: isAdmin ? '999999999999' : dec(u.role.discountLimitUsd).toFixed(2),
    dateWindowBack: isAdmin ? 36500 : u.role.dateWindowDaysBack,
    dateWindowForward: isAdmin ? 36500 : u.role.dateWindowDaysForward,
    ip: meta.ip ?? null, userAgent: meta.userAgent ?? null, sessionId: meta.sessionId ?? null,
  };
}

const ALL_FIELDS: string[] = [...FIELD_KEYS];
function allPerms(): string[] {
  return MODULES.flatMap((m) => ACTIONS.map((a) => `${m}:${a}`));
}

export function can(actor: Actor, module: Module, action: Action): boolean {
  return actor.permissions.has(`${module}:${action}`);
}
export function requirePermission(actor: Actor, module: Module, action: Action): void {
  if (!can(actor, module, action)) throw Errors.forbidden();
}
export function hasField(actor: Actor, f: FieldKey): boolean {
  return actor.fields.has(f);
}
export function requireField(actor: Actor, f: FieldKey): void {
  if (!hasField(actor, f)) throw Errors.forbidden();
}
export function hasCapability(actor: Actor, c: AdminCapability): boolean {
  return actor.capabilities.has(c);
}
export function requireCapability(actor: Actor, c: AdminCapability): void {
  if (!hasCapability(actor, c)) throw Errors.forbidden();
}
export function requireAdmin(actor: Actor): void {
  if (!actor.isAdmin) throw Errors.forbidden();
}
export function requireSuperAdmin(actor: Actor): void {
  if (!actor.isSuperAdmin) throw Errors.forbidden();
}
