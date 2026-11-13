import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { hashPassword } from '@/services/auth.service';
import { loadActor, type Actor } from '@/services/actor';

let cachedHash: string | undefined;
export const TEST_PASSWORD = 'Password12345';

export async function makeUser(roleCode: string, opts: { superAdmin?: boolean; username?: string } = {}): Promise<Actor> {
  cachedHash ??= await hashPassword(TEST_PASSWORD);
  const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
  const id = newId();
  await prisma.user.create({
    data: { id, username: opts.username ?? `${roleCode.toLowerCase()}_${id.slice(-6)}`, fullName: `مستخدم ${role.nameAr}`, passwordHash: cachedHash, roleId: role.id, isSuperAdmin: !!opts.superAdmin },
  });
  return loadActor(id, { ip: '127.0.0.1', userAgent: 'vitest' });
}

export async function makeSuperAdmin(): Promise<Actor> {
  return makeUser('ADMIN', { superAdmin: true });
}
