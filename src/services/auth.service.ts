import { hash, verify } from '@node-rs/argon2';
import { authenticator } from 'otplib';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { decrypt, encrypt, sha256 } from '@/lib/crypto';
import { audit } from './audit.service';
import { loadActor, requireSuperAdmin, requireAdmin, type Actor } from './actor';
import { notifyAdmins } from './notification.service';

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 } as const; // argon2id (OWASP 2024)
authenticator.options = { window: 1 };

export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_MINUTES = 15;
const IDLE_MIN = () => Number(process.env.SESSION_IDLE_MINUTES ?? 60);
const MAX_HOURS = () => Number(process.env.SESSION_MAX_HOURS ?? 12);

let dummyHash: string | undefined;

export async function hashPassword(pw: string): Promise<string> {
  return hash(pw, ARGON);
}

/** Password policy: ≥10 chars, letters + digits, not equal to username. Returns Arabic error or null. */
export function passwordPolicyError(pw: string, username?: string): string | null {
  if (pw.length < 10) return 'كلمة المرور يجب ألا تقل عن 10 أحرف.';
  if (pw.length > 128) return 'كلمة المرور طويلة جداً.';
  if (!/[A-Za-z؀-ۿ]/.test(pw) || !/\d/.test(pw)) return 'كلمة المرور يجب أن تحتوي على حروف وأرقام.';
  if (username && pw.toLowerCase().includes(username.toLowerCase())) return 'كلمة المرور يجب ألا تحتوي على اسم المستخدم.';
  return null;
}

function assertPolicy(pw: string, username?: string) {
  const e = passwordPolicyError(pw, username);
  if (e) throw Errors.validation(e);
}

export async function isSetupDone(): Promise<boolean> {
  return (await prisma.user.count()) > 0;
}

/** First-launch wizard: creates the Super Admin. Only works while there are no users. */
export async function setupSuperAdmin(input: { username: string; fullName: string; password: string; ip?: string | null; userAgent?: string | null }) {
  assertPolicy(input.password, input.username);
  if (!(await prisma.role.findUnique({ where: { code: 'ADMIN' } }))) {
    const { seedBase } = await import('./seed.service');
    await seedBase(prisma); // base reference data must exist (idempotent)
  }
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
  const passwordHash = await hashPassword(input.password);
  return prisma.$transaction(async (tx) => {
    // serialize concurrent wizard submissions
    await tx.$executeRawUnsafe('LOCK TABLE "users" IN EXCLUSIVE MODE');
    if ((await tx.user.count()) > 0) throw new AppError('SETUP_DONE', 'تم إعداد النظام مسبقاً.', 409);
    const id = newId();
    const u = await tx.user.create({
      data: { id, username: input.username.trim().toLowerCase(), fullName: input.fullName.trim(), passwordHash, roleId: adminRole.id, isSuperAdmin: true, passwordChangedAt: new Date() },
    });
    const actor = await loadActor(id, { ip: input.ip, userAgent: input.userAgent }, tx);
    await audit(tx, actor, { action: 'SETUP', module: 'USERS', entityType: 'User', entityId: id, descriptionAr: `إنشاء المدير العام «${u.fullName}» عبر معالج الإعداد`, after: u });
    return u;
  });
}

export interface LoginResult {
  token: string;
  needs2fa: boolean;
  mustChangePassword: boolean;
  expiresAt: Date;
}

export async function login(input: { username: string; password: string; ip?: string | null; userAgent?: string | null }): Promise<LoginResult> {
  const username = input.username.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { username }, include: { role: true } });
  const fail = async (reason: string, userId: string | null) => {
    await prisma.loginAttempt.create({ data: { id: newId(), username, userId, ip: input.ip ?? null, userAgent: input.userAgent ?? null, success: false, reason } });
    await prisma.auditLog.create({
      data: { action: 'LOGIN_FAILED', module: 'USERS', entityType: 'User', entityId: userId, username, descriptionAr: `محاولة دخول فاشلة لاسم المستخدم «${username}» (${reason})`, ip: input.ip ?? null, userAgent: input.userAgent ?? null },
    });
  };
  const generic = new AppError('INVALID_LOGIN', 'اسم المستخدم أو كلمة المرور غير صحيحة.', 401);
  if (!user) {
    dummyHash ??= await hashPassword('timing-equalizer-0');
    await verify(dummyHash, input.password).catch(() => false); // equalize timing for unknown users
    await fail('UNKNOWN_USER', null);
    throw generic;
  }
  if (!user.isActive) {
    await fail('INACTIVE', user.id);
    throw new AppError('INACTIVE', 'هذا الحساب موقوف. راجع مدير النظام.', 403);
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await fail('LOCKED', user.id);
    throw new AppError('LOCKED', `الحساب مقفل مؤقتاً بسبب محاولات دخول فاشلة متكررة. حاول بعد ${Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000)} دقيقة.`, 423);
  }
  const ok = await verify(user.passwordHash, input.password).catch(() => false);
  if (!ok) {
    const count = user.failedLoginCount + 1;
    const lock = count >= LOCKOUT_THRESHOLD;
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: lock ? 0 : count, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60000) : user.lockedUntil },
    });
    await fail(lock ? 'BAD_PASSWORD_LOCKED' : 'BAD_PASSWORD', user.id);
    if (user.isSuperAdmin || user.role.isAdmin) {
      await notifyAdmins(prisma, {
        type: 'ADMIN_FAILED_LOGIN',
        titleAr: 'محاولة دخول فاشلة لحساب مدير',
        bodyAr: `محاولة دخول فاشلة لحساب «${user.username}» من العنوان ${input.ip ?? 'غير معروف'}${lock ? ' — تم قفل الحساب مؤقتاً' : ''}.`,
        entityType: 'User', entityId: user.id,
      });
    }
    if (lock) throw new AppError('LOCKED', `تم قفل الحساب لمدة ${LOCKOUT_MINUTES} دقيقة بعد ${LOCKOUT_THRESHOLD} محاولات فاشلة.`, 423);
    throw generic;
  }
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + MAX_HOURS() * 3600000);
  const sessionId = newId();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await tx.session.create({
      data: { id: sessionId, userId: user.id, tokenHash: sha256(token), ip: input.ip ?? null, userAgent: input.userAgent ?? null, expiresAt, twoFactorOk: !user.totpEnabled },
    });
    await tx.loginAttempt.create({ data: { id: newId(), username, userId: user.id, ip: input.ip ?? null, userAgent: input.userAgent ?? null, success: true } });
    const actor = await loadActor(user.id, { ip: input.ip, userAgent: input.userAgent, sessionId }, tx);
    await audit(tx, actor, { action: 'LOGIN', module: 'USERS', entityType: 'User', entityId: user.id, descriptionAr: `تسجيل دخول «${user.username}»` });
  });
  return { token, needs2fa: user.totpEnabled, mustChangePassword: user.mustChangePassword, expiresAt };
}

export interface SessionInfo {
  sessionId: string;
  userId: string;
  twoFactorOk: boolean;
  mustChangePassword: boolean;
}

/** Validate a session token: not revoked, not expired, not idle, user active. Slides lastSeen. */
export async function validateSession(token: string | undefined | null): Promise<SessionInfo | null> {
  if (!token) return null;
  const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!s || s.revokedAt || !s.user.isActive) return null;
  const now = Date.now();
  if (s.expiresAt.getTime() <= now) return null;
  if (s.lastSeenAt.getTime() + IDLE_MIN() * 60000 <= now) {
    await prisma.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
    return null;
  }
  if (now - s.lastSeenAt.getTime() > 60000) await prisma.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  return { sessionId: s.id, userId: s.userId, twoFactorOk: s.twoFactorOk, mustChangePassword: s.user.mustChangePassword };
}

export async function verifyTwoFactor(token: string, code: string): Promise<void> {
  const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!s || s.revokedAt || s.expiresAt < new Date()) throw Errors.unauthenticated();
  if (!s.user.totpEnabled || !s.user.totpSecretEnc) return;
  if (!authenticator.check(code.replace(/\s/g, ''), decrypt(s.user.totpSecretEnc))) {
    await prisma.loginAttempt.create({ data: { id: newId(), username: s.user.username, userId: s.userId, ip: s.ip, success: false, reason: 'BAD_TOTP' } });
    const fails = await prisma.loginAttempt.count({ where: { userId: s.userId, reason: 'BAD_TOTP', at: { gte: new Date(Date.now() - 15 * 60000) } } });
    if (fails >= LOCKOUT_THRESHOLD) {
      await prisma.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
      await prisma.user.update({ where: { id: s.userId }, data: { lockedUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60000) } });
      throw new AppError('LOCKED', 'تم قفل الحساب مؤقتاً بسبب رموز تحقق خاطئة متكررة.', 423);
    }
    throw new AppError('BAD_TOTP', 'رمز التحقق غير صحيح.', 401);
  }
  await prisma.session.update({ where: { id: s.id }, data: { twoFactorOk: true } });
}

export async function logout(token: string, actor: Actor | null): Promise<void> {
  const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) } });
  if (!s) return;
  await prisma.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
  await audit(prisma, actor, { action: 'LOGOUT', module: 'USERS', entityType: 'User', entityId: s.userId, descriptionAr: 'تسجيل خروج' });
}

/** "Log out everywhere": revoke all sessions of a user (self, or admin for another user). */
export async function logoutEverywhere(actor: Actor, userId: string): Promise<number> {
  if (userId !== actor.userId) requireAdmin(actor);
  const r = await prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(prisma, actor, { action: 'LOGOUT_ALL', module: 'USERS', entityType: 'User', entityId: userId, descriptionAr: `تسجيل الخروج من جميع الأجهزة (${r.count} جلسة)` });
  return r.count;
}

export async function changeOwnPassword(actor: Actor, current: string, next: string): Promise<void> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: actor.userId } });
  if (!(await verify(u.passwordHash, current).catch(() => false))) throw new AppError('BAD_PASSWORD', 'كلمة المرور الحالية غير صحيحة.', 422);
  assertPolicy(next, u.username);
  if (await verify(u.passwordHash, next).catch(() => false)) throw Errors.validation('يجب اختيار كلمة مرور مختلفة عن الحالية.');
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(next), mustChangePassword: false, passwordChangedAt: new Date(), version: { increment: 1 } } });
    await tx.session.updateMany({ where: { userId: u.id, revokedAt: null, NOT: { id: actor.sessionId ?? '' } }, data: { revokedAt: new Date() } });
    await audit(tx, actor, { action: 'PASSWORD_CHANGE', module: 'USERS', entityType: 'User', entityId: u.id, descriptionAr: 'تغيير كلمة المرور (وإنهاء الجلسات الأخرى)' });
  });
}

/** Admin forces a reset: sets a temporary password and requires change at next login. */
export async function adminResetPassword(actor: Actor, userId: string, tempPassword: string): Promise<void> {
  requireAdmin(actor);
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { role: true } });
  if ((u.isSuperAdmin || u.role.isAdmin) && !actor.isSuperAdmin && u.id !== actor.userId) requireSuperAdmin(actor);
  assertPolicy(tempPassword, u.username);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, version: { increment: 1 } } });
    await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, actor, { action: 'PASSWORD_RESET', module: 'USERS', entityType: 'User', entityId: userId, descriptionAr: `إعادة تعيين كلمة مرور «${u.username}» وإلزامه بتغييرها` });
  });
}

/** TOTP enrollment step 1: returns secret + otpauth URL (stored encrypted, not yet enabled). */
export async function beginTotpEnrollment(actor: Actor): Promise<{ secret: string; otpauth: string }> {
  if (!actor.isAdmin) throw new AppError('TOTP_ADMIN_ONLY', 'التحقق الثنائي متاح لحسابات المدراء.', 403);
  const secret = authenticator.generateSecret(20);
  await prisma.user.update({ where: { id: actor.userId }, data: { totpSecretEnc: encrypt(secret), totpEnabled: false } });
  return { secret, otpauth: authenticator.keyuri(actor.username, 'Forza Cars', secret) };
}

export async function confirmTotpEnrollment(actor: Actor, code: string): Promise<void> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: actor.userId } });
  if (!u.totpSecretEnc) throw Errors.validation('ابدأ التفعيل أولاً.');
  if (!authenticator.check(code.replace(/\s/g, ''), decrypt(u.totpSecretEnc))) throw new AppError('BAD_TOTP', 'رمز التحقق غير صحيح.', 422);
  await prisma.user.update({ where: { id: u.id }, data: { totpEnabled: true } });
  await audit(prisma, actor, { action: 'TWO_FACTOR', module: 'USERS', entityType: 'User', entityId: u.id, descriptionAr: 'تفعيل التحقق الثنائي (TOTP)' });
}

export async function disableTotp(actor: Actor, userId: string): Promise<void> {
  if (userId !== actor.userId) requireSuperAdmin(actor);
  await prisma.user.update({ where: { id: userId }, data: { totpEnabled: false, totpSecretEnc: null } });
  await audit(prisma, actor, { action: 'TWO_FACTOR', module: 'USERS', entityType: 'User', entityId: userId, descriptionAr: 'إيقاف التحقق الثنائي' });
}

export async function listSessions(userId: string) {
  return prisma.session.findMany({ where: { userId, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' } });
}
