import type { AccountType, Subledger } from '@prisma/client';
import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { Errors } from '@/lib/errors';
import { audit } from '../audit.service';
import { requirePermission, requireAdmin, type Actor } from '../actor';

export async function createAccount(actor: Actor, input: { code: string; nameAr: string; parentId: string; subledger?: Subledger; isPostable?: boolean }) {
  requireAdmin(actor);
  const parent = await prisma.account.findUnique({ where: { id: input.parentId } });
  if (!parent) throw Errors.notFound('الحساب الأب');
  if (!/^\d{1,10}$/.test(input.code) || !input.code.startsWith(parent.code)) throw Errors.validation(`رمز الحساب يجب أن يكون أرقاماً ويبدأ برمز الحساب الأب (${parent.code}).`);
  if (await prisma.account.findUnique({ where: { code: input.code } })) throw Errors.validation('رمز الحساب مستخدم.');
  if (parent.isPostable) {
    const used = await prisma.journalLine.count({ where: { accountId: parent.id } });
    if (used > 0) throw Errors.validation('لا يمكن إضافة حساب فرعي تحت حساب عليه حركات.');
  }
  return prisma.$transaction(async (tx) => {
    if (parent.isPostable) await tx.account.update({ where: { id: parent.id }, data: { isPostable: false } });
    const a = await tx.account.create({
      data: { id: newId(), code: input.code, nameAr: input.nameAr.trim(), type: parent.type as AccountType, parentId: parent.id, isPostable: input.isPostable ?? true, subledger: input.subledger ?? 'NONE', createdById: actor.userId },
    });
    await audit(tx, actor, { action: 'CREATE', module: 'ACCOUNTING', entityType: 'Account', entityId: a.id, descriptionAr: `إضافة حساب ${a.code} ${a.nameAr}`, after: a });
    return a;
  });
}

export async function updateAccount(actor: Actor, id: string, input: { nameAr: string; isActive: boolean; version: number }) {
  requirePermission(actor, 'ACCOUNTING', 'edit');
  const a = await prisma.account.findUnique({ where: { id } });
  if (!a) throw Errors.notFound('الحساب');
  if (!input.isActive && a.isSystem) throw Errors.validation('لا يمكن إيقاف حساب أساسي يستخدمه الترحيل الآلي.');
  if (!input.isActive) {
    const bal = await prisma.journalLine.aggregate({ where: { accountId: id }, _sum: { debitUsd: true, creditUsd: true } });
    if (!(bal._sum.debitUsd ?? 0).toString().match(/^0(\.0+)?$/) || !(bal._sum.creditUsd ?? 0).toString().match(/^0(\.0+)?$/)) {
      if (!(bal._sum.debitUsd?.equals(bal._sum.creditUsd ?? 0) ?? true)) throw Errors.validation('لا يمكن إيقاف حساب له رصيد.');
    }
  }
  return prisma.$transaction(async (tx) => {
    const r = await tx.account.updateMany({ where: { id, version: input.version }, data: { nameAr: input.nameAr.trim(), isActive: input.isActive, version: { increment: 1 }, updatedById: actor.userId } });
    if (!r.count) throw Errors.conflict();
    const after = await tx.account.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: 'UPDATE', module: 'ACCOUNTING', entityType: 'Account', entityId: id, descriptionAr: `تعديل الحساب ${a.code}`, before: a, after });
    return after;
  });
}
