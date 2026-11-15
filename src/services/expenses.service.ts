import type { Currency, Prisma } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requirePermission, type Actor } from './actor';
import { syncSource, type PostingDoc } from './accounting/engine';
import { convert } from '@/domain/money';
import { fromDbDate, toDbDate, type IsoDate } from '@/domain/dates';
import { assertBusinessDate, resolveRate } from './settings.service';
import { getCashAccount } from './treasury.service';

export interface ExpenseInput {
  businessDate: IsoDate;
  categoryId: string;
  description: string;
  amount: string;
  currency: Currency;
  exchangeRate?: string | null;
  cashAccountId: string;
  attachmentId?: string | null;
  notes?: string | null;
  version?: number;
}

/** P-18: Dr expense (category's GL account) / Cr cash box. */
export async function syncExpense(tx: Tx, actor: Actor | null, id: string) {
  const e = await tx.expense.findUniqueOrThrow({ where: { id } });
  const docs: PostingDoc[] = [];
  if (!e.deletedAt) {
    const cat = await tx.lookupItem.findUniqueOrThrow({ where: { id: e.categoryId } });
    const gl = cat.glAccountId ?? (await tx.account.findUniqueOrThrow({ where: { systemKey: 'EXP_OTHER' } })).id;
    const ca = await tx.cashAccount.findUniqueOrThrow({ where: { id: e.cashAccountId } });
    const memo = `مصروف: ${cat.labelAr} — ${e.description}`;
    docs.push({
      businessDate: fromDbDate(e.businessDate)!, descriptionAr: memo,
      lines: [
        { account: { id: gl }, debit: e.amountUsd, currency: e.currency, amountOriginal: e.amount, rate: e.exchangeRate, amountLyd: e.amountLyd, memo },
        { account: { id: ca.glAccountId }, credit: e.amountUsd, currency: ca.currency, amountOriginal: e.amount, rate: e.exchangeRate, amountLyd: e.amountLyd, cashAccountId: ca.id, memo },
      ],
    });
  }
  await syncSource(tx, actor, 'EXPENSE', id, docs);
}

async function validate(tx: Tx, actor: Actor, i: ExpenseInput) {
  const cat = await tx.lookupItem.findFirst({ where: { id: i.categoryId, listType: 'EXPENSE_CATEGORY', deletedAt: null } });
  if (!cat) throw Errors.validation('اختر بند المصروف.');
  if (cat.glAccountId) {
    // accounts that need a sub-ledger (e.g. salaries → employee) cannot be posted from a plain expense
    const gl = await tx.account.findUnique({ where: { id: cat.glAccountId } });
    if (gl && gl.subledger !== 'NONE') throw Errors.validation(gl.systemKey === 'EXP_SALARIES' ? 'الرواتب تُسجّل من شاشة «الموظفون والرواتب» (مسير الرواتب) وليس من المصاريف.' : `البند «${cat.labelAr}» مرتبط بحساب يتطلب حساباً فرعياً ولا يُسجّل من المصاريف.`);
  }
  if (!i.description.trim()) throw Errors.validation('الوصف مطلوب.');
  const ca = await getCashAccount(tx, i.cashAccountId);
  if (ca.currency !== i.currency) throw Errors.validation('عملة الخزينة يجب أن تطابق عملة المصروف.');
  const rate = await resolveRate(actor, i.businessDate, i.exchangeRate, tx);
  const cv = convert(i.amount, i.currency, rate);
  if (cv.amount.lte(0)) throw Errors.validation('المبلغ يجب أن يكون أكبر من صفر.');
  return { cat, ca, rate, cv };
}

export async function createExpense(actor: Actor, input: ExpenseInput) {
  requirePermission(actor, 'EXPENSES', 'create');
  assertBusinessDate(actor, input.businessDate);
  return prisma.$transaction(async (tx) => {
    const v = await validate(tx, actor, input);
    const e = await tx.expense.create({
      data: { id: newId(), businessDate: toDbDate(input.businessDate), categoryId: input.categoryId, description: input.description.trim(), amount: v.cv.amount.toFixed(4), currency: input.currency, exchangeRate: v.rate, amountUsd: v.cv.amountUsd.toFixed(4), amountLyd: v.cv.amountLyd.toFixed(4), cashAccountId: input.cashAccountId, attachmentId: input.attachmentId ?? null, notes: input.notes ?? null, createdById: actor.userId },
    });
    await syncExpense(tx, actor, e.id);
    await audit(tx, actor, { action: 'CREATE', module: 'EXPENSES', entityType: 'Expense', entityId: e.id, descriptionAr: `مصروف «${v.cat.labelAr}» ${v.cv.amount.toFixed(2)} ${input.currency}: ${e.description}`, after: e });
    return e;
  });
}

export async function updateExpense(actor: Actor, id: string, input: ExpenseInput) {
  requirePermission(actor, 'EXPENSES', 'edit');
  return prisma.$transaction(async (tx) => {
    const before = await tx.expense.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw Errors.notFound('المصروف');
    if (fromDbDate(before.businessDate) !== input.businessDate) assertBusinessDate(actor, input.businessDate);
    const v = await validate(tx, actor, input);
    const r = await tx.expense.updateMany({
      where: { id, version: input.version ?? -1 },
      data: { businessDate: toDbDate(input.businessDate), categoryId: input.categoryId, description: input.description.trim(), amount: v.cv.amount.toFixed(4), currency: input.currency, exchangeRate: v.rate, amountUsd: v.cv.amountUsd.toFixed(4), amountLyd: v.cv.amountLyd.toFixed(4), cashAccountId: input.cashAccountId, attachmentId: input.attachmentId ?? null, notes: input.notes ?? null, version: { increment: 1 }, updatedById: actor.userId },
    });
    if (!r.count) throw Errors.conflict();
    await syncExpense(tx, actor, id);
    const after = await tx.expense.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: 'UPDATE', module: 'EXPENSES', entityType: 'Expense', entityId: id, descriptionAr: `تعديل مصروف: ${after.description}`, before, after });
    return after;
  });
}

export async function listExpenses(actor: Actor, f: { from?: IsoDate; to?: IsoDate; categoryId?: string; q?: string; page?: number; pageSize?: number }) {
  requirePermission(actor, 'EXPENSES', 'view');
  const where: Prisma.ExpenseWhereInput = {
    deletedAt: null,
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(f.q ? { description: { contains: f.q, mode: 'insensitive' } } : {}),
    ...(f.from || f.to ? { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } : {}),
  };
  const pageSize = Math.min(f.pageSize ?? 50, 200);
  const page = Math.max(f.page ?? 1, 1);
  const [rows, total, sums] = await Promise.all([
    prisma.expense.findMany({ where, orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.expense.count({ where }),
    prisma.expense.aggregate({ where, _sum: { amountUsd: true, amountLyd: true } }),
  ]);
  return { rows, total, page, pageSize, totalUsd: sums._sum.amountUsd?.toString() ?? '0', totalLyd: sums._sum.amountLyd?.toString() ?? '0' };
}
