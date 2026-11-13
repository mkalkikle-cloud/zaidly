import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors, isUniqueViolation } from '@/lib/errors';
import { audit } from './audit.service';
import { requireAdmin, requirePermission, requireSuperAdmin, type Actor } from './actor';
import { hashPassword, passwordPolicyError } from './auth.service';
import { ACTIONS, ADMIN_CAPABILITIES, FIELD_KEYS, MODULES, type AdminCapability } from '@/domain/permissions';

export async function listUsers(actor: Actor) {
  requirePermission(actor, 'USERS', 'view');
  return prisma.user.findMany({
    orderBy: [{ isActive: 'desc' }, { username: 'asc' }],
    select: {
      id: true, username: true, fullName: true, email: true, isActive: true, isSuperAdmin: true, mustChangePassword: true,
      lastLoginAt: true, lockedUntil: true, totpEnabled: true, version: true, role: { select: { id: true, nameAr: true, code: true, isAdmin: true } },
      adminGrants: { select: { capability: true } },
      _count: { select: { sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } } } },
    },
  });
}

export async function createUser(actor: Actor, input: { username: string; fullName: string; email?: string | null; password: string; roleId: string }) {
  requirePermission(actor, 'USERS', 'create');
  const role = await prisma.role.findUnique({ where: { id: input.roleId } });
  if (!role || role.deletedAt) throw Errors.notFound('الدور');
  if (role.isAdmin) requireSuperAdmin(actor); // only Super Admin creates admins
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw Errors.validation('اسم المستخدم: 3–32 حرفاً لاتينياً أو أرقاماً أو (. _ -).');
  const pe = passwordPolicyError(input.password, username);
  if (pe) throw Errors.validation(pe);
  try {
    return await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { id: newId(), username, fullName: input.fullName.trim(), email: input.email ?? null, passwordHash: await hashPassword(input.password), roleId: role.id, mustChangePassword: true, createdById: actor.userId },
      });
      await audit(tx, actor, { action: 'CREATE', module: 'USERS', entityType: 'User', entityId: u.id, descriptionAr: `إنشاء المستخدم «${u.username}» بدور «${role.nameAr}»`, after: u });
      return u;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw Errors.validation('اسم المستخدم مستخدم مسبقاً.');
    throw e;
  }
}

export async function updateUser(actor: Actor, id: string, input: { fullName: string; email?: string | null; roleId: string; version: number }) {
  requirePermission(actor, 'USERS', 'edit');
  const before = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!before) throw Errors.notFound('المستخدم');
  const role = await prisma.role.findUnique({ where: { id: input.roleId } });
  if (!role || role.deletedAt) throw Errors.notFound('الدور');
  if (before.isSuperAdmin && input.roleId !== before.roleId) throw Errors.validation('لا يمكن تغيير دور المدير العام.');
  if (role.isAdmin !== before.role.isAdmin || before.role.isAdmin) requireSuperAdmin(actor);
  return prisma.$transaction(async (tx) => {
    const r = await tx.user.updateMany({ where: { id, version: input.version }, data: { fullName: input.fullName.trim(), email: input.email ?? null, roleId: role.id, version: { increment: 1 }, updatedById: actor.userId } });
    if (r.count === 0) throw Errors.conflict();
    const after = await tx.user.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, {
      action: before.roleId !== role.id ? 'PERMISSION_CHANGE' : 'UPDATE', module: 'USERS', entityType: 'User', entityId: id,
      descriptionAr: before.roleId !== role.id ? `تغيير دور «${before.username}» من «${before.role.nameAr}» إلى «${role.nameAr}»` : `تعديل بيانات المستخدم «${before.username}»`,
      before, after,
    });
    if (before.roleId !== role.id) await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    return after;
  });
}

/** Users are never deleted (D-30) — only activated/deactivated. */
export async function setUserActive(actor: Actor, id: string, active: boolean) {
  requirePermission(actor, 'USERS', 'edit');
  const u = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!u) throw Errors.notFound('المستخدم');
  if (u.isSuperAdmin) throw Errors.validation('لا يمكن إيقاف المدير العام.');
  if (u.role.isAdmin) requireSuperAdmin(actor);
  if (u.id === actor.userId) throw Errors.validation('لا يمكنك إيقاف حسابك.');
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { isActive: active, version: { increment: 1 }, updatedById: actor.userId } });
    if (!active) await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, actor, { action: 'UPDATE', module: 'USERS', entityType: 'User', entityId: id, descriptionAr: `${active ? 'تفعيل' : 'إيقاف'} المستخدم «${u.username}»`, before: { isActive: u.isActive }, after: { isActive: active } });
  });
}

export async function unlockUser(actor: Actor, id: string) {
  requireAdmin(actor);
  await prisma.user.update({ where: { id }, data: { lockedUntil: null, failedLoginCount: 0 } });
  await audit(prisma, actor, { action: 'UPDATE', module: 'USERS', entityType: 'User', entityId: id, descriptionAr: 'فك قفل الحساب' });
}

/** Super Admin grants admin-only capabilities to a non-admin user. */
export async function setAdminGrants(actor: Actor, userId: string, caps: AdminCapability[]) {
  requireSuperAdmin(actor);
  const valid = caps.filter((c) => (ADMIN_CAPABILITIES as readonly string[]).includes(c));
  const before = await prisma.adminGrant.findMany({ where: { userId } });
  await prisma.$transaction(async (tx) => {
    await tx.adminGrant.deleteMany({ where: { userId } });
    if (valid.length) await tx.adminGrant.createMany({ data: valid.map((c) => ({ id: newId(), userId, capability: c, grantedById: actor.userId })) });
    await audit(tx, actor, { action: 'PERMISSION_CHANGE', module: 'USERS', entityType: 'User', entityId: userId, descriptionAr: 'تعديل الصلاحيات الخاصة بالمدير الممنوحة للمستخدم', before: before.map((b) => b.capability), after: valid });
  });
}

// ─────────────── roles ───────────────

export async function listRoles(actor: Actor) {
  requirePermission(actor, 'USERS', 'view');
  return prisma.role.findMany({ where: { deletedAt: null }, include: { permissions: true, fieldPermissions: true, _count: { select: { users: true } } }, orderBy: { createdAt: 'asc' } });
}

export interface RoleInput {
  nameAr: string;
  discountLimitUsd: string;
  dateWindowDaysBack: number;
  dateWindowDaysForward: number;
  permissions: Array<{ module: string; action: string }>;
  fields: string[];
  version?: number;
}

function cleanPerms(input: RoleInput) {
  const perms = input.permissions.filter(
    (p) => (MODULES as readonly string[]).includes(p.module) && (ACTIONS as readonly string[]).includes(p.action)
      && !['BACKUPS', 'AUDIT', 'RECYCLE_BIN'].includes(p.module), // admin-only modules can't go to custom roles
  );
  const uniq = [...new Map(perms.map((p) => [`${p.module}:${p.action}`, p])).values()];
  const fields = [...new Set(input.fields.filter((f) => (FIELD_KEYS as readonly string[]).includes(f)))];
  return { perms: uniq, fields };
}

export async function createRole(actor: Actor, input: RoleInput) {
  requireAdmin(actor);
  const { perms, fields } = cleanPerms(input);
  const id = newId();
  const code = `CUSTOM_${id.slice(-8).toUpperCase()}`;
  return prisma.$transaction(async (tx) => {
    const role = await tx.role.create({
      data: { id, code, nameAr: input.nameAr.trim(), discountLimitUsd: input.discountLimitUsd, dateWindowDaysBack: input.dateWindowDaysBack, dateWindowDaysForward: input.dateWindowDaysForward, createdById: actor.userId },
    });
    if (perms.length) await tx.rolePermission.createMany({ data: perms.map((p) => ({ roleId: id, ...p })) });
    if (fields.length) await tx.roleFieldPermission.createMany({ data: fields.map((fieldKey) => ({ roleId: id, fieldKey })) });
    await audit(tx, actor, { action: 'PERMISSION_CHANGE', module: 'USERS', entityType: 'Role', entityId: id, descriptionAr: `إنشاء دور جديد «${role.nameAr}»`, after: { role, perms, fields } });
    return role;
  });
}

export async function updateRole(actor: Actor, id: string, input: RoleInput) {
  requireAdmin(actor);
  const role = await prisma.role.findUnique({ where: { id }, include: { permissions: true, fieldPermissions: true } });
  if (!role || role.deletedAt) throw Errors.notFound('الدور');
  if (role.isAdmin) throw new AppError('ADMIN_ROLE_FIXED', 'صلاحيات دور المدير ثابتة (كل الصلاحيات).', 422);
  const { perms, fields } = cleanPerms(input);
  return prisma.$transaction(async (tx) => {
    const r = await tx.role.updateMany({
      where: { id, version: input.version ?? role.version },
      data: { nameAr: input.nameAr.trim(), discountLimitUsd: input.discountLimitUsd, dateWindowDaysBack: input.dateWindowDaysBack, dateWindowDaysForward: input.dateWindowDaysForward, version: { increment: 1 }, updatedById: actor.userId },
    });
    if (r.count === 0) throw Errors.conflict();
    await tx.rolePermission.deleteMany({ where: { roleId: id } });
    await tx.roleFieldPermission.deleteMany({ where: { roleId: id } });
    if (perms.length) await tx.rolePermission.createMany({ data: perms.map((p) => ({ roleId: id, ...p })) });
    if (fields.length) await tx.roleFieldPermission.createMany({ data: fields.map((fieldKey) => ({ roleId: id, fieldKey })) });
    await audit(tx, actor, {
      action: 'PERMISSION_CHANGE', module: 'USERS', entityType: 'Role', entityId: id, descriptionAr: `تعديل صلاحيات الدور «${input.nameAr}»`,
      before: { perms: role.permissions.map((p) => `${p.module}:${p.action}`), fields: role.fieldPermissions.map((f) => f.fieldKey), discountLimitUsd: role.discountLimitUsd },
      after: { perms: perms.map((p) => `${p.module}:${p.action}`), fields, discountLimitUsd: input.discountLimitUsd },
    });
    return tx.role.findUniqueOrThrow({ where: { id } });
  });
}

export async function deleteRole(actor: Actor, id: string) {
  requireAdmin(actor);
  const role = await prisma.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
  if (!role || role.deletedAt) throw Errors.notFound('الدور');
  if (role.isSystem) throw Errors.validation('لا يمكن حذف الأدوار الأساسية (يمكن تعديلها فقط).');
  if (role._count.users > 0) throw Errors.validation('لا يمكن حذف دور مرتبط بمستخدمين. انقل المستخدمين إلى دور آخر أولاً.');
  await prisma.$transaction(async (tx) => {
    await tx.role.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, actor, { action: 'DELETE', module: 'USERS', entityType: 'Role', entityId: id, descriptionAr: `حذف الدور «${role.nameAr}»`, before: role });
  });
}
