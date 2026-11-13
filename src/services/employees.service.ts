import type { Currency, EmployeeTxKind } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requirePermission, type Actor } from './actor';
import { accountId, syncSource, type PostingDoc } from './accounting/engine';
import { convert, dec, round2, sum } from '@/domain/money';
import { addDays, fromDbDate, toDbDate, type IsoDate } from '@/domain/dates';
import { assertBusinessDate, rateForDate, resolveRate } from './settings.service';
import { getCashAccount } from './treasury.service';

export interface EmployeeInput { userId?: string | null; fullName: string; phone?: string | null; jobTitle?: string | null; hireDate?: IsoDate | null; salaryAmount: string; salaryCurrency: Currency; commissionAmount?: string | null; commissionCurrency?: Currency | null; isActive?: boolean; version?: number }

export async function saveEmployee(actor: Actor, input: EmployeeInput & { id?: string }) {
  requirePermission(actor, 'EMPLOYEES', input.id ? 'edit' : 'create');
  if (!input.fullName.trim()) throw Errors.validation('الاسم مطلوب.');
  const data = {
    userId: input.userId || null, fullName: input.fullName.trim(), phone: input.phone ?? null, jobTitle: input.jobTitle ?? null, hireDate: input.hireDate ? toDbDate(input.hireDate) : null,
    salaryAmount: dec(input.salaryAmount || 0).toFixed(4), salaryCurrency: input.salaryCurrency, commissionAmount: input.commissionAmount ? dec(input.commissionAmount).toFixed(4) : null,
    commissionCurrency: input.commissionAmount ? input.commissionCurrency ?? 'USD' : null, isActive: input.isActive ?? true,
  };
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      const before = await tx.employee.findUniqueOrThrow({ where: { id: input.id } });
      const r = await tx.employee.updateMany({ where: { id: input.id, version: input.version ?? -1 }, data: { ...data, version: { increment: 1 }, updatedById: actor.userId } });
      if (!r.count) throw Errors.conflict();
      const after = await tx.employee.findUniqueOrThrow({ where: { id: input.id } });
      await audit(tx, actor, { action: 'UPDATE', module: 'EMPLOYEES', entityType: 'Employee', entityId: input.id, descriptionAr: `تعديل بيانات الموظف «${after.fullName}»`, before, after });
      return after;
    }
    const e = await tx.employee.create({ data: { id: newId(), ...data, createdById: actor.userId } });
    await audit(tx, actor, { action: 'CREATE', module: 'EMPLOYEES', entityType: 'Employee', entityId: e.id, descriptionAr: `إضافة الموظف «${e.fullName}»`, after: e });
    return e;
  });
}

// ─────────────── employee transactions (P-25 … P-27) ───────────────

const KIND_AR: Record<EmployeeTxKind, string> = { ADVANCE: 'سلفة', DEDUCTION: 'خصم', BONUS: 'مكافأة', COMMISSION: 'عمولة', ADVANCE_RECOVERY: 'استرداد سلفة', SALARY_PAYMENT: 'صرف راتب' };

export async function syncEmployeeTx(tx: Tx, actor: Actor | null, id: string) {
  const t = await tx.employeeTransaction.findUniqueOrThrow({ where: { id }, include: { employee: true } });
  const docs: PostingDoc[] = [];
  // payroll-generated items (bonus/deduction/recovery) are posted by the payroll run itself
  if (!t.deletedAt && !t.payrollRunId) {
    const memo = `${KIND_AR[t.kind]} — ${t.employee.fullName}${t.note ? `: ${t.note}` : ''}`;
    const base = { currency: t.currency, amountOriginal: t.amount, rate: t.exchangeRate, amountLyd: t.amountLyd, employeeId: t.employeeId, memo };
    const cash = async (side: 'debit' | 'credit') => {
      const ca = await tx.cashAccount.findUniqueOrThrow({ where: { id: t.cashAccountId! } });
      return { account: { id: ca.glAccountId }, [side]: t.amountUsd, currency: ca.currency, amountOriginal: t.amount, rate: t.exchangeRate, amountLyd: t.amountLyd, cashAccountId: ca.id, memo };
    };
    const date = fromDbDate(t.businessDate)!;
    if (t.kind === 'ADVANCE') docs.push({ businessDate: date, descriptionAr: memo, lines: [{ account: 'EMPLOYEE_ADVANCES', debit: t.amountUsd, ...base }, await cash('credit') as never] });
    if (t.kind === 'SALARY_PAYMENT') docs.push({ businessDate: date, descriptionAr: memo, lines: [{ account: 'SALARIES_PAYABLE', debit: t.amountUsd, ...base }, await cash('credit') as never] });
    if (t.kind === 'BONUS') docs.push({ businessDate: date, descriptionAr: memo, lines: [{ account: 'BONUSES', debit: t.amountUsd, ...base }, { account: 'SALARIES_PAYABLE', credit: t.amountUsd, ...base }] });
    if (t.kind === 'DEDUCTION') docs.push({ businessDate: date, descriptionAr: memo, lines: [{ account: 'SALARIES_PAYABLE', debit: t.amountUsd, ...base }, { account: 'OTHER_INCOME', credit: t.amountUsd, ...base }] });
    if (t.kind === 'ADVANCE_RECOVERY') docs.push({ businessDate: date, descriptionAr: memo, lines: [{ account: 'SALARIES_PAYABLE', debit: t.amountUsd, ...base }, { account: 'EMPLOYEE_ADVANCES', credit: t.amountUsd, ...base }] });
  }
  await syncSource(tx, actor, 'EMPLOYEE_TX', id, docs);
}

export async function createEmployeeTx(actor: Actor, input: { employeeId: string; kind: EmployeeTxKind; businessDate: IsoDate; amount: string; currency: Currency; exchangeRate?: string | null; cashAccountId?: string | null; note?: string | null }) {
  requirePermission(actor, 'EMPLOYEES', 'create');
  if (input.kind === 'COMMISSION') throw Errors.validation('العمولات تُحتسب تلقائياً عند تأكيد البيع.');
  assertBusinessDate(actor, input.businessDate);
  return prisma.$transaction(async (tx) => {
    const e = await tx.employee.findUnique({ where: { id: input.employeeId } });
    if (!e || e.deletedAt) throw Errors.notFound('الموظف');
    const needsCash = input.kind === 'ADVANCE' || input.kind === 'SALARY_PAYMENT';
    if (needsCash) {
      if (!input.cashAccountId) throw Errors.validation('اختر الخزينة.');
      const ca = await getCashAccount(tx, input.cashAccountId);
      if (ca.currency !== input.currency) throw Errors.validation('عملة الخزينة يجب أن تطابق العملة.');
    }
    const rate = await resolveRate(actor, input.businessDate, input.exchangeRate, tx);
    const cv = convert(input.amount, input.currency, rate);
    if (cv.amount.lte(0)) throw Errors.validation('المبلغ يجب أن يكون أكبر من صفر.');
    const t = await tx.employeeTransaction.create({ data: { id: newId(), employeeId: e.id, kind: input.kind, businessDate: toDbDate(input.businessDate), amount: cv.amount.toFixed(4), currency: input.currency, exchangeRate: rate, amountUsd: cv.amountUsd.toFixed(4), amountLyd: cv.amountLyd.toFixed(4), cashAccountId: needsCash ? input.cashAccountId! : null, note: input.note ?? null, createdById: actor.userId } });
    await syncEmployeeTx(tx, actor, t.id);
    await audit(tx, actor, { action: 'CREATE', module: 'EMPLOYEES', entityType: 'EmployeeTransaction', entityId: t.id, descriptionAr: `${KIND_AR[t.kind]} ${cv.amount.toFixed(2)} ${input.currency} — ${e.fullName}`, after: t });
    return t;
  });
}

// ─────────────── payroll (P-26) ───────────────

export async function syncPayroll(tx: Tx, actor: Actor | null, runId: string) {
  const run = await tx.payrollRun.findUniqueOrThrow({ where: { id: runId }, include: { lines: { include: { employee: true } } } });
  const docs: PostingDoc[] = [];
  if (!run.deletedAt && run.status === 'POSTED') {
    const date = fromDbDate(run.businessDate)!;
    for (const l of run.lines) {
      const rate = dec(l.exchangeRate);
      const u = (x: unknown) => (l.currency === 'USD' ? round2(x as string) : round2(dec(x as string).div(rate)));
      const memo = `رواتب ${run.periodMonth}/${run.periodYear} — ${l.employee.fullName}`;
      const base = { currency: l.currency, rate, employeeId: l.employeeId, memo };
      const baseU = u(l.base), bonU = u(l.bonuses), dedU = u(l.deductions), recU = u(l.advanceRecovery);
      const netU = baseU.plus(bonU).minus(dedU).minus(recU);
      docs.push({
        businessDate: date, descriptionAr: memo,
        lines: [
          { account: 'EXP_SALARIES', debit: baseU, amountOriginal: l.base, ...base },
          { account: 'BONUSES', debit: bonU, amountOriginal: l.bonuses, ...base },
          { account: 'SALARIES_PAYABLE', credit: netU, amountOriginal: l.net, ...base },
          { account: 'EMPLOYEE_ADVANCES', credit: recU, amountOriginal: l.advanceRecovery, ...base },
          { account: 'OTHER_INCOME', credit: dedU, amountOriginal: l.deductions, ...base },
        ] as PostingDoc['lines'],
      });
    }
  }
  await syncSource(tx, actor, 'PAYROLL', runId, docs);
}

/** Prepare a monthly payroll draft: base salary + bonuses/deductions entered for the month + advance recovery. */
export async function preparePayroll(actor: Actor, year: number, month: number, businessDate: IsoDate, recoveries: Record<string, string> = {}) {
  requirePermission(actor, 'EMPLOYEES', 'create');
  assertBusinessDate(actor, businessDate);
  return prisma.$transaction(async (tx) => {
    const dup = await tx.payrollRun.findFirst({ where: { periodYear: year, periodMonth: month, deletedAt: null } });
    if (dup) throw Errors.validation('يوجد كشف رواتب لهذا الشهر.');
    const from = `${year}-${String(month).padStart(2, '0')}-01`;
    const to = addDays(month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`, -1);
    const rate = await rateForDate(businessDate, tx);
    const run = await tx.payrollRun.create({ data: { id: newId(), periodYear: year, periodMonth: month, businessDate: toDbDate(businessDate), createdById: actor.userId } });
    const emps = await tx.employee.findMany({ where: { deletedAt: null, isActive: true } });
    for (const e of emps) {
      const items = await tx.employeeTransaction.findMany({ where: { employeeId: e.id, deletedAt: null, payrollRunId: null, businessDate: { gte: toDbDate(from), lte: toDbDate(to) }, kind: { in: ['BONUS', 'DEDUCTION'] } } });
      const inCur = (x: { amount: unknown; currency: Currency; amountUsd: unknown; amountLyd: unknown }) => (x.currency === e.salaryCurrency ? dec(x.amount as string) : e.salaryCurrency === 'USD' ? dec(x.amountUsd as string) : dec(x.amountLyd as string));
      const bonuses = round2(sum(items.filter((i) => i.kind === 'BONUS').map(inCur)));
      const deductions = round2(sum(items.filter((i) => i.kind === 'DEDUCTION').map(inCur)));
      const base = round2(e.salaryAmount);
      const recovery = round2(recoveries[e.id] ?? 0);
      const net = base.plus(bonuses).minus(deductions).minus(recovery);
      if (net.lt(0)) throw Errors.validation(`صافي راتب «${e.fullName}» سالب. راجع الخصومات واسترداد السلف.`);
      await tx.payrollLine.create({ data: { id: newId(), payrollRunId: run.id, employeeId: e.id, currency: e.salaryCurrency, exchangeRate: rate, base: base.toFixed(4), bonuses: bonuses.toFixed(4), deductions: deductions.toFixed(4), advanceRecovery: recovery.toFixed(4), net: net.toFixed(4) } });
      // these items are now part of the run: their standalone postings are removed, the run posts them
      for (const it of items) {
        await tx.employeeTransaction.update({ where: { id: it.id }, data: { payrollRunId: run.id } });
        await syncEmployeeTx(tx, actor, it.id);
      }
    }
    await audit(tx, actor, { action: 'CREATE', module: 'EMPLOYEES', entityType: 'PayrollRun', entityId: run.id, descriptionAr: `إعداد كشف رواتب ${month}/${year}` });
    return run;
  });
}

export async function postPayroll(actor: Actor, runId: string) {
  requirePermission(actor, 'EMPLOYEES', 'approve');
  return prisma.$transaction(async (tx) => {
    const run = await tx.payrollRun.findUniqueOrThrow({ where: { id: runId } });
    if (run.status === 'POSTED') throw Errors.validation('الكشف مرحّل مسبقاً.');
    await tx.payrollRun.update({ where: { id: runId }, data: { status: 'POSTED', postedAt: new Date(), version: { increment: 1 } } });
    await syncPayroll(tx, actor, runId);
    await audit(tx, actor, { action: 'POST', module: 'EMPLOYEES', entityType: 'PayrollRun', entityId: runId, descriptionAr: `ترحيل كشف رواتب ${run.periodMonth}/${run.periodYear}` });
  });
}

/** Employee account: advances balance + salaries payable (USD) with movement lines. */
export async function employeeStatement(actor: Actor, employeeId: string) {
  requirePermission(actor, 'EMPLOYEES', 'view');
  const e = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId } });
  const adv = await accountId(prisma, 'EMPLOYEE_ADVANCES');
  const pay = await accountId(prisma, 'SALARIES_PAYABLE');
  const lines = await prisma.journalLine.findMany({ where: { employeeId, accountId: { in: [adv, pay] } }, include: { entry: { select: { businessDate: true, descriptionAr: true, entryNo: true, kind: true } } }, orderBy: [{ entry: { businessDate: 'asc' } }, { entry: { postedAt: 'asc' } }] });
  let advances = dec(0);
  let payable = dec(0);
  const rows = lines.map((l) => {
    const net = dec(l.debitUsd).minus(dec(l.creditUsd));
    if (l.accountId === adv) advances = advances.plus(net); else payable = payable.minus(net);
    return { id: l.id, date: fromDbDate(l.entry.businessDate)!, entryNo: l.entry.entryNo, description: l.entry.descriptionAr, account: l.accountId === adv ? 'سلف' : 'مستحقات', debit: dec(l.debitUsd).toFixed(2), credit: dec(l.creditUsd).toFixed(2), currency: l.currency, original: dec(l.amountOriginal).toFixed(2) };
  });
  const txs = await prisma.employeeTransaction.findMany({ where: { employeeId, deletedAt: null }, orderBy: { businessDate: 'desc' } });
  return { employee: e, advancesUsd: advances.toFixed(2), payableUsd: payable.toFixed(2), rows, transactions: txs };
}
