import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeSuperAdmin, makeUser } from '../helpers/actors';
import { prisma } from '@/lib/db';
import { can, hasCapability, hasField, loadActor } from '@/services/actor';
import { createRole, createUser, setAdminGrants, setUserActive, updateRole, listUsers } from '@/services/users.service';
import { searchAudit } from '@/services/audit-query.service';

describe('roles & permissions (server-side)', () => {
  beforeAll(freshDatabase);

  it('default matrix: sales cannot see cost/profit, accountant can', async () => {
    const sales = await makeUser('SALES');
    const acc = await makeUser('ACCOUNTANT');
    expect(hasField(sales, 'cost.view')).toBe(false);
    expect(hasField(sales, 'profit.view')).toBe(false);
    expect(hasField(sales, 'balance.view')).toBe(true);
    expect(hasField(acc, 'profit.view')).toBe(true);
    expect(can(sales, 'ORDERS', 'delete')).toBe(false);
    expect(can(sales, 'ACCOUNTING', 'view')).toBe(false);
    expect(can(acc, 'ACCOUNTING', 'create')).toBe(true);
  });

  it('admin-only capabilities are not held by other roles', async () => {
    for (const code of ['ACCOUNTANT', 'SALES', 'DATA_ENTRY', 'LOGISTICS', 'VIEWER']) {
      const a = await makeUser(code);
      for (const c of ['balance_sheet.view', 'date.change_any', 'delete.permanent', 'backup.restore', 'audit.view_full', 'period.edit_closed'] as const) {
        expect(hasCapability(a, c)).toBe(false);
      }
      await expect(searchAudit(a, {})).rejects.toThrow(/صلاحية/);
    }
  });

  it('only super admin can create admins or grant admin capabilities', async () => {
    const sa = await makeSuperAdmin();
    const admin = await makeUser('ADMIN');
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
    await expect(createUser(admin, { username: 'newadmin', fullName: 'x', password: 'Qwerty12345zz', roleId: adminRole.id })).rejects.toThrow(/صلاحية/);
    await createUser(sa, { username: 'newadmin', fullName: 'x', password: 'Qwerty12345zz', roleId: adminRole.id });
    const acc = await makeUser('ACCOUNTANT');
    await expect(setAdminGrants(admin, acc.userId, ['balance_sheet.view'])).rejects.toThrow(/صلاحية/);
    await setAdminGrants(sa, acc.userId, ['balance_sheet.view']);
    expect(hasCapability(await loadActor(acc.userId), 'balance_sheet.view')).toBe(true);
  });

  it('non-admin users cannot manage users', async () => {
    const sales = await makeUser('SALES');
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'VIEWER' } });
    await expect(listUsers(sales)).rejects.toThrow(/صلاحية/);
    await expect(createUser(sales, { username: 'abc', fullName: 'x', password: 'Qwerty12345zz', roleId: role.id })).rejects.toThrow(/صلاحية/);
  });

  it('custom roles with granular matrix + field permissions; admin-only modules stripped', async () => {
    const admin = await makeUser('ADMIN');
    const role = await createRole(admin, {
      nameAr: 'صراف', discountLimitUsd: '0', dateWindowDaysBack: 1, dateWindowDaysForward: 0,
      permissions: [{ module: 'PAYMENTS', action: 'view' }, { module: 'PAYMENTS', action: 'create' }, { module: 'BACKUPS', action: 'view' }],
      fields: ['balance.view', 'bogus.key'],
    });
    const perms = await prisma.rolePermission.findMany({ where: { roleId: role.id } });
    expect(perms.map((p) => `${p.module}:${p.action}`).sort()).toEqual(['PAYMENTS:create', 'PAYMENTS:view']);
    await expect(updateRole(admin, role.id, { nameAr: 'صراف', discountLimitUsd: '0', dateWindowDaysBack: 0, dateWindowDaysForward: 0, permissions: [], fields: [], version: 99 })).rejects.toThrow(/مستخدم آخر/);
    expect(await prisma.auditLog.count({ where: { entityType: 'Role', entityId: role.id, action: 'PERMISSION_CHANGE' } })).toBe(1);
  });

  it('deactivated users lose access; users with history are never deleted', async () => {
    const admin = await makeUser('ADMIN');
    const v = await makeUser('VIEWER');
    await setUserActive(admin, v.userId, false);
    await expect(loadActor(v.userId)).rejects.toThrow();
    expect(await prisma.user.count({ where: { id: v.userId } })).toBe(1);
  });
});
