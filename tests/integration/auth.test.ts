import { beforeAll, describe, expect, it } from 'vitest';
import { authenticator } from 'otplib';
import { freshDatabase } from '../helpers/db';
import { prisma } from '@/lib/db';
import {
  setupSuperAdmin, login, validateSession, logoutEverywhere, verifyTwoFactor, beginTotpEnrollment, confirmTotpEnrollment,
  changeOwnPassword, adminResetPassword, passwordPolicyError, isSetupDone,
} from '@/services/auth.service';
import { loadActor } from '@/services/actor';
import { createUser } from '@/services/users.service';

describe('authentication', () => {
  beforeAll(freshDatabase);

  it('setup wizard creates the super admin exactly once', async () => {
    expect(await isSetupDone()).toBe(false);
    const u = await setupSuperAdmin({ username: 'Owner', fullName: 'المالك', password: 'StrongPass123' });
    expect(u.isSuperAdmin).toBe(true);
    expect(u.username).toBe('owner');
    expect(u.passwordHash.startsWith('$argon2id$')).toBe(true);
    await expect(setupSuperAdmin({ username: 'x2', fullName: 'x', password: 'StrongPass123' })).rejects.toThrow(/مسبقاً/);
    expect(await prisma.auditLog.count({ where: { action: 'SETUP' } })).toBe(1);
  });

  it('password policy', () => {
    expect(passwordPolicyError('short1')).toMatch(/10/);
    expect(passwordPolicyError('onlyletterslong')).toMatch(/أرقام/);
    expect(passwordPolicyError('ahmed12345678', 'ahmed')).toMatch(/اسم المستخدم/);
    expect(passwordPolicyError('GoodPass12345')).toBeNull();
  });

  it('login creates a valid session; wrong password is rejected generically', async () => {
    await expect(login({ username: 'owner', password: 'wrong-pass-1' })).rejects.toThrow(/غير صحيحة/);
    const r = await login({ username: 'owner', password: 'StrongPass123', ip: '1.2.3.4' });
    const s = await validateSession(r.token);
    expect(s?.twoFactorOk).toBe(true);
    expect(await prisma.loginAttempt.count({ where: { success: false } })).toBeGreaterThan(0);
  });

  it('locks the account after 5 failed attempts', async () => {
    const owner = await loadActor((await prisma.user.findUniqueOrThrow({ where: { username: 'owner' } })).id);
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'SALES' } });
    await createUser(owner, { username: 'sara', fullName: 'سارة', password: 'Qwerty12345zz', roleId: role.id });
    for (let i = 0; i < 4; i++) await expect(login({ username: 'sara', password: 'bad-password-9' })).rejects.toThrow(/غير صحيحة/);
    await expect(login({ username: 'sara', password: 'bad-password-9' })).rejects.toThrow(/قفل/);
    await expect(login({ username: 'sara', password: 'Qwerty12345zz' })).rejects.toThrow(/مقفل/);
  });

  it('admin failed login notifies admins', async () => {
    await expect(login({ username: 'owner', password: 'bad-password-9' })).rejects.toThrow();
    expect(await prisma.notification.count({ where: { type: 'ADMIN_FAILED_LOGIN' } })).toBeGreaterThan(0);
  });

  it('new users must change password; forced reset revokes sessions', async () => {
    const owner = await loadActor((await prisma.user.findUniqueOrThrow({ where: { username: 'owner' } })).id);
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'VIEWER' } });
    const u = await createUser(owner, { username: 'viewer1', fullName: 'مشاهد', password: 'Qwerty98765yy', roleId: role.id });
    const r = await login({ username: 'viewer1', password: 'Qwerty98765yy' });
    expect(r.mustChangePassword).toBe(true);
    const s = await validateSession(r.token);
    const actor = await loadActor(u.id, { sessionId: s!.sessionId });
    await changeOwnPassword(actor, 'Qwerty98765yy', 'Another12345x');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).mustChangePassword).toBe(false);
    await adminResetPassword(owner, u.id, 'TempReset12345');
    expect(await validateSession(r.token)).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).mustChangePassword).toBe(true);
  });

  it('log out everywhere revokes all sessions', async () => {
    const a = await login({ username: 'owner', password: 'StrongPass123' });
    const b = await login({ username: 'owner', password: 'StrongPass123' });
    const owner = await loadActor((await prisma.user.findUniqueOrThrow({ where: { username: 'owner' } })).id);
    expect(await logoutEverywhere(owner, owner.userId)).toBeGreaterThanOrEqual(2);
    expect(await validateSession(a.token)).toBeNull();
    expect(await validateSession(b.token)).toBeNull();
  });

  it('idle timeout expires a session', async () => {
    const r = await login({ username: 'owner', password: 'StrongPass123' });
    const s = await validateSession(r.token);
    await prisma.session.update({ where: { id: s!.sessionId }, data: { lastSeenAt: new Date(Date.now() - 2 * 3600 * 1000) } });
    expect(await validateSession(r.token)).toBeNull();
  });

  it('TOTP 2FA for admins: session is pending until a valid code', async () => {
    const owner = await loadActor((await prisma.user.findUniqueOrThrow({ where: { username: 'owner' } })).id);
    const { secret } = await beginTotpEnrollment(owner);
    await expect(confirmTotpEnrollment(owner, '000000')).rejects.toThrow();
    await confirmTotpEnrollment(owner, authenticator.generate(secret));
    const r = await login({ username: 'owner', password: 'StrongPass123' });
    expect(r.needs2fa).toBe(true);
    expect((await validateSession(r.token))?.twoFactorOk).toBe(false);
    await expect(verifyTwoFactor(r.token, '123456')).rejects.toThrow(/غير صحيح/);
    await verifyTwoFactor(r.token, authenticator.generate(secret));
    expect((await validateSession(r.token))?.twoFactorOk).toBe(true);
  });
});
