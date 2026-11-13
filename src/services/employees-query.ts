import { prisma } from '@/lib/db';
import { requirePermission, type Actor } from './actor';

export async function employeesOverview(actor: Actor) {
  requirePermission(actor, 'EMPLOYEES', 'view');
  const [employees, runs, users] = await Promise.all([
    prisma.employee.findMany({ where: { deletedAt: null }, include: { user: { select: { username: true } } }, orderBy: { fullName: 'asc' } }),
    prisma.payrollRun.findMany({ where: { deletedAt: null }, include: { lines: { include: { employee: { select: { fullName: true } } } } }, orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }], take: 24 }),
    prisma.user.findMany({ where: { isActive: true }, select: { id: true, fullName: true, username: true } }),
  ]);
  return { employees, runs, users };
}
