import type { Currency, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from '../audit.service';
import { requireCapability, requirePermission, type Actor } from '../actor';
import { accountId, postEntry, reverseSource, trialBalance, type PostingLine } from './engine';
import { dec, round2, sum } from '@/domain/money';
import { addDays, fromDbDate, toDbDate, todayTripoli, type IsoDate } from '@/domain/dates';
import { assertBusinessDate } from '../settings.service';

export interface ManualLine {
  accountId: string;
  debit?: string;
  credit?: string;
  currency: Currency;
  amountOriginal?: string;
  rate: string;
  customerId?: string | null;
  supplierId?: string | null;
  orderId?: string | null;
  employeeId?: string | null;
  cashAccountId?: string | null;
  memo?: string | null;
}

function toPosting(lines: ManualLine[]): PostingLine[] {
  return lines.map((l) => {
    const usd = dec(l.debit || 0).gt(0) ? dec(l.debit!) : dec(l.credit || 0);
    const orig = l.amountOriginal ? dec(l.amountOriginal) : l.currency === 'USD' ? usd : round2(usd.times(dec(l.rate)));
    return {
      account: { id: l.accountId }, debit: l.debit || undefined, credit: l.credit || undefined, currency: l.currency, amountOriginal: orig, rate: l.rate,
      customerId: l.customerId ?? null, supplierId: l.supplierId ?? null, orderId: l.orderId ?? null, employeeId: l.employeeId ?? null, cashAccountId: l.cashAccountId ?? null, memo: l.memo ?? null,
    };
  });
}

/** Manual journal entry (admin/accountant): must balance; posted immutably; corrections via reversal. */
export async function createManualEntry(actor: Actor, input: { businessDate: IsoDate; descriptionAr: string; lines: ManualLine[] }) {
  requirePermission(actor, 'ACCOUNTING', 'create');
  assertBusinessDate(actor, input.businessDate);
  if (!input.descriptionAr.trim()) throw Errors.validation('اكتب بيان القيد.');
  if (input.lines.length < 2) throw Errors.validation('القيد يحتاج سطرين على الأقل.');
  const dr = sum(input.lines.map((l) => l.debit || 0));
  const cr = sum(input.lines.map((l) => l.credit || 0));
  if (!round2(dr).eq(round2(cr))) throw Errors.validation(`القيد غير متوازن: مدين ${round2(dr).toFixed(2)} ≠ دائن ${round2(cr).toFixed(2)}.`);
  for (const l of input.lines) {
    const acc = await prisma.account.findUnique({ where: { id: l.accountId } });
    if (!acc) throw Errors.validation('حساب غير موجود.');
    if (acc.systemKey && ['INVENTORY', 'COGS', 'ACCRUED_CUSTOMS', 'UNALLOCATED_SHIPPING'].includes(acc.systemKey)) {
      throw Errors.validation(`الحساب «${acc.nameAr}» يُدار آلياً من السيارات والحاويات ولا يقبل قيوداً يدوية (حفاظاً على تطابق التكلفة).`);
    }
  }
  return prisma.$transaction(async (tx) => {
    const sourceId = newId();
    const id = await postEntry(tx, actor, 'MANUAL', sourceId, { businessDate: input.businessDate, descriptionAr: input.descriptionAr.trim(), kind: 'MANUAL', lines: toPosting(input.lines) });
    await audit(tx, actor, { action: 'CREATE', module: 'ACCOUNTING', entityType: 'JournalEntry', entityId: id, descriptionAr: `قيد يدوي: ${input.descriptionAr}`, after: input });
    return { id, sourceId };
  });
}

export async function reverseManualEntry(actor: Actor, sourceId: string, reason: string) {
  requirePermission(actor, 'ACCOUNTING', 'delete');
  if (!reason || reason.trim().length < 3) throw Errors.validation('اكتب سبب العكس.');
  return prisma.$transaction(async (tx) => {
    const e = await tx.journalEntry.findFirst({ where: { sourceId, sourceType: { in: ['MANUAL', 'OPENING'] }, isActive: true } });
    if (!e) throw Errors.notFound('القيد');
    await reverseSource(tx, actor, e.sourceType, sourceId);
    await audit(tx, actor, { action: 'DELETE', module: 'ACCOUNTING', entityType: 'JournalEntry', entityId: e.id, descriptionAr: `عكس القيد ${e.entryNo}: ${reason}` });
  });
}

/**
 * Opening balances wizard (go-live): cash per box, customer balances, supplier balances, capital.
 * Any difference goes to «أرصدة افتتاحية» equity (P-32).
 */
export async function postOpeningBalances(actor: Actor, input: {
  businessDate: IsoDate;
  cash: Array<{ cashAccountId: string; amount: string; rate: string }>;
  customers: Array<{ customerId: string; amountUsd: string }>; // + owes us, − we owe
  suppliers: Array<{ supplierId: string; amountUsd: string }>; // + we owe them
  capitalUsd?: string;
}) {
  if (!actor.isAdmin) throw Errors.forbidden('الأرصدة الافتتاحية');
  const exists = await prisma.journalEntry.count({ where: { sourceType: 'OPENING', isActive: true } });
  if (exists) throw new AppError('OPENING_EXISTS', 'تم ترحيل الأرصدة الافتتاحية مسبقاً. اعكسها أولاً لإعادة إدخالها.', 409);
  return prisma.$transaction(async (tx) => {
    const lines: PostingLine[] = [];
    for (const c of input.cash) {
      if (dec(c.amount).isZero()) continue;
      const ca = await tx.cashAccount.findUniqueOrThrow({ where: { id: c.cashAccountId } });
      const usd = ca.currency === 'USD' ? round2(c.amount) : round2(dec(c.amount).div(dec(c.rate)));
      lines.push({ account: { id: ca.glAccountId }, debit: usd, currency: ca.currency, amountOriginal: c.amount, rate: c.rate, cashAccountId: ca.id, memo: 'رصيد افتتاحي' });
    }
    for (const c of input.customers) {
      const a = round2(c.amountUsd);
      if (a.isZero()) continue;
      lines.push({ account: a.gt(0) ? 'RECEIVABLE' : 'CUSTOMER_DEPOSITS', [a.gt(0) ? 'debit' : 'credit']: a.abs(), currency: 'USD', amountOriginal: a.abs(), rate: '1', customerId: c.customerId, memo: 'رصيد افتتاحي' } as PostingLine);
    }
    for (const s of input.suppliers) {
      const a = round2(s.amountUsd);
      if (a.isZero()) continue;
      const { payableKey } = await import('../ledger/projections');
      lines.push({ account: a.gt(0) ? await payableKey(tx, s.supplierId) : 'SUPPLIER_ADVANCES', [a.gt(0) ? 'credit' : 'debit']: a.abs(), currency: 'USD', amountOriginal: a.abs(), rate: '1', supplierId: s.supplierId, memo: 'رصيد افتتاحي' } as PostingLine);
    }
    if (input.capitalUsd && !dec(input.capitalUsd).isZero()) lines.push({ account: 'CAPITAL', credit: round2(input.capitalUsd), currency: 'USD', amountOriginal: round2(input.capitalUsd), rate: '1', memo: 'رأس المال الافتتاحي' });
    const dr = sum(lines.map((l) => l.debit ?? 0));
    const cr = sum(lines.map((l) => l.credit ?? 0));
    const diff = round2(dr.minus(cr));
    if (!diff.isZero()) lines.push({ account: 'OPENING_EQUITY', [diff.gt(0) ? 'credit' : 'debit']: diff.abs(), currency: 'USD', amountOriginal: diff.abs(), rate: '1', memo: 'فرق الأرصدة الافتتاحية' } as PostingLine);
    if (lines.length < 2) throw Errors.validation('أدخل رصيداً واحداً على الأقل.');
    const sourceId = newId();
    const id = await postEntry(tx, actor, 'OPENING', sourceId, { businessDate: input.businessDate, descriptionAr: 'الأرصدة الافتتاحية', kind: 'OPENING', lines });
    await audit(tx, actor, { action: 'CREATE', module: 'ACCOUNTING', entityType: 'JournalEntry', entityId: id, descriptionAr: 'ترحيل الأرصدة الافتتاحية', after: input });
    return { id, sourceId };
  });
}

// ─────────────── period closing ───────────────

export async function listPeriods() {
  return prisma.fiscalPeriod.findMany({ orderBy: [{ year: 'desc' }, { month: 'desc' }] });
}

export async function closePeriod(actor: Actor, year: number, month: number) {
  requireCapability(actor, 'period.edit_closed');
  return prisma.$transaction(async (tx) => {
    const end = addDays(month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`, -1);
    if (end >= todayTripoli()) throw Errors.validation('لا يمكن إغلاق شهر لم ينتهِ بعد.');
    const tb = await trialBalance(tx, { to: end });
    if (!tb.balanced) throw new AppError('UNBALANCED', 'ميزان المراجعة غير متوازن — لا يمكن الإغلاق.', 409);
    const p = await tx.fiscalPeriod.upsert({ where: { year_month: { year, month } }, create: { id: newId(), year, month, status: 'CLOSED', closedById: actor.userId, closedAt: new Date() }, update: { status: 'CLOSED', closedById: actor.userId, closedAt: new Date(), version: { increment: 1 } } });
    await audit(tx, actor, { action: 'CLOSE_PERIOD', module: 'ACCOUNTING', entityType: 'FiscalPeriod', entityId: p.id, descriptionAr: `إغلاق الفترة ${month}/${year}` });
    return p;
  });
}

export async function reopenPeriod(actor: Actor, year: number, month: number, reason: string) {
  requireCapability(actor, 'period.edit_closed');
  if (!reason || reason.trim().length < 3) throw Errors.validation('اكتب سبب إعادة الفتح.');
  return prisma.$transaction(async (tx) => {
    const p = await tx.fiscalPeriod.findUnique({ where: { year_month: { year, month } } });
    if (!p || p.status !== 'CLOSED') throw Errors.validation('الفترة غير مغلقة.');
    const log = [...((p.reopenLog as Prisma.JsonArray) ?? []), { at: new Date().toISOString(), by: actor.username, reason }];
    const after = await tx.fiscalPeriod.update({ where: { id: p.id }, data: { status: 'OPEN', reopenLog: log as Prisma.InputJsonValue, version: { increment: 1 } } });
    await audit(tx, actor, { action: 'REOPEN_PERIOD', module: 'ACCOUNTING', entityType: 'FiscalPeriod', entityId: p.id, descriptionAr: `إعادة فتح الفترة ${month}/${year}: ${reason}` });
    return after;
  });
}

/** Year-end closing (P-33): moves revenue/COGS/expense balances to retained earnings. */
export async function closeYear(actor: Actor, year: number) {
  requireCapability(actor, 'period.edit_closed');
  for (let m = 1; m <= 12; m++) {
    const p = await prisma.fiscalPeriod.findUnique({ where: { year_month: { year, month: m } } });
    if (p?.status !== 'CLOSED') throw Errors.validation(`أغلق جميع أشهر ${year} أولاً (الشهر ${m} مفتوح).`);
  }
  if (await prisma.journalEntry.count({ where: { sourceType: 'YEAR_CLOSE', sourceId: String(year), isActive: true } })) throw Errors.validation('تم إقفال السنة مسبقاً.');
  const tb = await trialBalance(prisma, { from: `${year}-01-01`, to: `${year}-12-31` });
  const pl = tb.rows.filter((r) => ['REVENUE', 'COGS', 'EXPENSE'].includes(r.type) && !dec(r.balance).isZero());
  const lines: PostingLine[] = pl.map((r) => {
    const b = dec(r.balance);
    return { account: { id: r.accountId }, [b.gt(0) ? 'credit' : 'debit']: b.abs(), currency: 'USD', amountOriginal: b.abs(), rate: '1', memo: 'إقفال السنة' } as PostingLine;
  });
  const net = sum(pl.map((r) => dec(r.balance)));
  if (!net.isZero()) lines.push({ account: 'RETAINED_EARNINGS', [net.gt(0) ? 'debit' : 'credit']: net.abs(), currency: 'USD', amountOriginal: net.abs(), rate: '1', memo: 'صافي ربح/خسارة السنة' } as PostingLine);
  if (lines.length < 2) throw Errors.validation('لا توجد أرصدة لإقفالها.');
  // the closing entry is dated 31/12 inside a closed period → temporarily allowed only for this source
  return prisma.$transaction(async (tx) => {
    await tx.fiscalPeriod.update({ where: { year_month: { year, month: 12 } }, data: { status: 'OPEN' } });
    const id = await postEntry(tx, actor, 'YEAR_CLOSE', String(year), { businessDate: `${year}-12-31`, descriptionAr: `إقفال السنة المالية ${year}`, kind: 'CLOSING', lines });
    await tx.fiscalPeriod.update({ where: { year_month: { year, month: 12 } }, data: { status: 'CLOSED' } });
    await audit(tx, actor, { action: 'CLOSE_PERIOD', module: 'ACCOUNTING', entityType: 'FiscalPeriod', entityId: String(year), descriptionAr: `إقفال السنة المالية ${year} (صافي ${net.neg().toFixed(2)} $)` });
    return { id, netProfit: net.neg().toFixed(2) };
  });
}

// ─────────────── journal & GL views ───────────────

export async function journal(actor: Actor, f: { from?: IsoDate; to?: IsoDate; sourceType?: string; q?: string; includeReversals?: boolean; page?: number; pageSize?: number }) {
  requirePermission(actor, 'ACCOUNTING', 'view');
  const where: Prisma.JournalEntryWhereInput = {
    ...(f.includeReversals ? {} : { isActive: true }),
    ...(f.sourceType ? { sourceType: f.sourceType } : {}),
    ...(f.q ? { OR: [{ descriptionAr: { contains: f.q, mode: 'insensitive' } }, { entryNo: { contains: f.q.toUpperCase() } }] } : {}),
    ...(f.from || f.to ? { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } : {}),
  };
  const pageSize = Math.min(f.pageSize ?? 50, 200);
  const page = Math.max(f.page ?? 1, 1);
  const [rows, total] = await Promise.all([
    prisma.journalEntry.findMany({ where, include: { lines: { include: { account: { select: { code: true, nameAr: true } } }, orderBy: { lineNo: 'asc' } } }, orderBy: [{ businessDate: 'desc' }, { postedAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.journalEntry.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function generalLedger(actor: Actor, accId: string, f: { from?: IsoDate; to?: IsoDate }) {
  requirePermission(actor, 'ACCOUNTING', 'view');
  const acc = await prisma.account.findUniqueOrThrow({ where: { id: accId } });
  const ids = acc.isPostable ? [acc.id] : (await descendants(acc.id)).filter((a) => a.isPostable).map((a) => a.id);
  const openingAgg = f.from ? await prisma.journalLine.aggregate({ where: { accountId: { in: ids }, entry: { businessDate: { lt: toDbDate(f.from) } } }, _sum: { debitUsd: true, creditUsd: true } }) : null;
  const opening = openingAgg ? dec(openingAgg._sum.debitUsd).minus(dec(openingAgg._sum.creditUsd)) : dec(0);
  const lines = await prisma.journalLine.findMany({
    where: { accountId: { in: ids }, entry: { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } },
    include: { entry: { select: { businessDate: true, entryNo: true, descriptionAr: true, kind: true } }, account: { select: { code: true, nameAr: true } } },
    orderBy: [{ entry: { businessDate: 'asc' } }, { entry: { postedAt: 'asc' } }, { lineNo: 'asc' }], take: 20000,
  });
  let bal = opening;
  return {
    account: acc, opening: opening.toFixed(2),
    rows: lines.map((l) => {
      bal = bal.plus(dec(l.debitUsd)).minus(dec(l.creditUsd));
      return { id: l.id, date: fromDbDate(l.entry.businessDate)!, entryNo: l.entry.entryNo, description: l.memo ?? l.entry.descriptionAr, account: `${l.account.code} ${l.account.nameAr}`, debit: dec(l.debitUsd).toFixed(2), credit: dec(l.creditUsd).toFixed(2), balance: bal.toFixed(2), currency: l.currency, original: dec(l.amountOriginal).toFixed(2), reversal: l.entry.kind === 'REVERSAL' };
    }),
    closing: bal.toFixed(2),
  };
}

export async function descendants(id: string) {
  const all = await prisma.account.findMany();
  const out: typeof all = [];
  const walk = (pid: string) => all.filter((a) => a.parentId === pid).forEach((a) => { out.push(a); walk(a.id); });
  const self = all.find((a) => a.id === id);
  if (self) out.push(self);
  walk(id);
  return out;
}

export { accountId };
